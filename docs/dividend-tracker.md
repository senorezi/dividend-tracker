# Dividend Tracker

Your stock holdings in up to 5 accounts, each holding's value, gain or loss, and next dividend, from the previous trading day's close. Visitors see a sample portfolio with real prices and dividends; only the owner signs in, with Google, to see and edit theirs. It's served at **https://dividends.carlcastillo.dev** (see [Server](#server)).

One of four projects in Carl Castillo's portfolio, each in its own repository. How it was planned and built: [docs/updates/2026-12-21-dividend-calculator-plan.md](updates/2026-12-21-dividend-calculator-plan.md). Why it's built this way: [docs/adr/](adr/).

## Layout

`web/` is the whole application: Next.js 16 and React 19, with its data in PostgreSQL ([why](adr/0006-postgres-for-the-portfolio-data.md)). Until 2026-12-28 it was in SQLite, which the code can still use while it's kept as a way back. It follows clean architecture, and `web/tests/architecture.test.ts` enforces the direction of imports:

| Folder | Holds | May import |
|---|---|---|
| `core/domain/` | The rules: holdings, next payouts, the page's math | Only itself |
| `core/application/` | Use cases and the ports they need | The domain and itself |
| `infrastructure/` | Adapters: Postgres, SQLite, Massive, Google, cookie signing, settings | `core/`, never `app/` or `composition.ts` |
| `database/` | The Postgres tables (`migrations/`), and the scripts that make them and copy `dividends.db` into them | Only itself |
| `jobs/` | What k3s runs on a schedule | Only itself |
| `composition.ts` | The one place that picks which adapter fills which port | Everything |
| `app/` | Pages, client components and API routes; only API routes use `composition.ts` | `core/`, `lib/`; never `infrastructure/` outside `app/api/` |
| `lib/` | Words, formats, routes and input rules shared by pages and routes | `core/` |

## Run it

```powershell
cd web
npm ci
npm run dev
```

Then open http://localhost:3000. Settings go in `web/.env.local` (gitignored; Next.js reads it when the server starts):

| Variable | Default | What it's for |
|---|---|---|
| `DIVIDENDS_DATABASE_URL` | none | The Postgres database, such as `postgresql://dividends:<password>@localhost:5432/dividends`. Make its tables first (see [Setting up Postgres on the PC](#setting-up-postgres-on-the-pc)). Empty: the SQLite file below |
| `DIVIDENDS_DB` | `dividends.db` in the project folder (one up from `web/`) | The SQLite file, created on first use |
| `DIVIDENDS_TEST_DATABASE_URL` | none | For the tests only: any Postgres database whose role may create others |
| `MASSIVE_API_KEY` | none | The daily fetch's key; without it the fetch fails and the rest of the site works |
| `DIVIDENDS_REFRESH_SECRET` | none | What the refresh request must send; without it the refresh endpoint answers 503 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | The Google Cloud **web** client for sign-in |
| `AUTH_ALLOWED_EMAIL` | none | The one Google address that may sign in |
| `SESSION_SECRET` | none | Signs the session cookie; at least 32 characters (`openssl rand -hex 32`). Changing it signs you out |
| `SITE_URL` | `http://localhost:3000` | Where the site is reached: the sign-in's redirect URI is `SITE_URL/api/auth/google/callback`, and redirects after sign-in go here |

Sign-in stays off (the sign-in page says "Sign-in isn't set up on this server yet", and everyone sees the sample) until all four of `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAIL` and `SESSION_SECRET` are set.

### Setting up Postgres on the PC

Once. It asks for the `postgres` password, then for a new one for `dividends`, and shows neither:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE ROLE dividends LOGIN CREATEDB;" -c "CREATE DATABASE dividends OWNER dividends;" -c "\password dividends"
```

Then add `DIVIDENDS_TEST_DATABASE_URL=postgresql://dividends:<password>@localhost:5432/dividends` to `web/.env.local`. In a password, write `/` as `%2F`, `#` as `%23` and `%` as `%25`.

To run the site on it, make the tables, copy what's in `dividends.db` if you like, then put the address in `web/.env.local` as `DIVIDENDS_DATABASE_URL` too. From `web/`:

```powershell
$env:DIVIDENDS_DATABASE_URL = "postgresql://dividends:<password>@localhost:5432/dividends"
node database/migrate.mjs
node database/copy-from-sqlite.mjs ..\dividends.db   # into empty tables only; compares every row
```

## Tests

From `web/`:

```powershell
npm test               # unit, route, database and architecture tests (vitest); needs Postgres, see above
npx next typegen       # once, and after adding a page: the route types tsc needs
npx tsc --noEmit       # type check
npm run lint
npm run build          # production build
```

The database tests make their own databases, named `dividends_test_…`, and drop them at the end. Without `DIVIDENDS_TEST_DATABASE_URL` they fail instead of being skipped.

CI (`.github/workflows/ci.yml`) runs all of them on every push, with a Postgres 18 beside them, and ShellCheck on `scripts/`. A second workflow builds the website's image: see [The container image](#the-container-image). On Windows, run `npm test` from a terminal whose path starts with a capital `C:`; from `c:\...` (VS Code sometimes opens folders that way) vitest loads itself twice and every suite fails with "Cannot read properties of undefined (reading 'config')".

## What it shows

`/`:

- **Header:** the title, one line on what it shows, then a status line: "Sample portfolio: real prices and dividends, made-up shares and costs. Sign in" (signed out) or "Your holdings. Sign out" (signed in), and which close the prices are from ("Prices as of close Fri, Dec 18."). When the latest fetch failed, or the prices are more than 4 days old, the line says so in Ink and weight 500 (not red: Alert Red is under 4.5:1 as small text).
- **Accounts:** a tab per account, in the order they were added, each with its own chart, table and totals. With two or more, **All accounts** comes first and opens by default: one row per ticker, shares added up, avg cost weighted by shares, nothing to edit. The open tab is in the address (`/?account=2`, the account's number, never its name), so a reload or a bookmark comes back to it; an unknown number opens the first tab. Arrow keys, Home and End move between tabs. The sample has two accounts, "Individual Brokerage" and "Roth IRA". How it was planned: [updates/2026-12-28-accounts-plan.md](updates/2026-12-28-accounts-plan.md).
- **Signed in, changing accounts:** **Add account** after the tabs asks for a name and opens the new account at its Ticker field. **Rename** and **Remove** act on the open account. Remove asks first ("Remove Roth IRA and its 12 holdings?", with focus on Keep) and takes the holdings with it. At most **5 accounts** and at least one; names are 1–30 characters, and no two the same (case doesn't matter).
- **Upcoming dividends:** what the holdings are expected to pay, a calendar quarter at a time ([plan](updates/2026-12-28-income-by-month-plan.md)). On top, the quarter's total; then a bar per month, with its amount in whole dollars. Announced dividends are solid, in line color 1; estimates are dashed with a light fill, the site's mark for a guess, stacked on top. Beside them (under them on a phone) is every payment of the quarter, by month: the day, the ticker, announced or estimated, and the amount. The list scrolls on its own, so the bars stay in view; clicking a month brings its payments to the top. (For a few hours on 2026-12-28 it showed one month at a time, with the math and a line saying how much was announced.)
  - **Q1 to Q4** switch between this quarter and the next three. Once nothing is left to be paid in this quarter, in any account, they start with the next one. One in the following year says so ("Q1 2028"). All four share one scale.
  - **This quarter** counts only what's still to come. A month that's over is dimmed, with no bar.
  - **The bars rise** when they're new: on opening the page, another quarter or another account. Selecting a month or changing a holding doesn't replay it. With reduced motion they appear in place.
  - Until this change (2026-12-28) the card was "Next dividend payouts": one bar per holding, only its next dividend, with the details on hover.
- **Holdings:** a table, one row per ticker: Ticker, Avg cost, Shares, Price, Total, Gain/loss (dollars, then percent, with + or −, no red or green), Next payout (with a dashed **estimated** tag on estimates), Payout. Sorted by next payout when the page opens; click a heading to sort by it, again to reverse; missing values stay last. A totals row adds Total, Gain/loss and Payout. A price that isn't in yet says "Next update", and a ticker the market data doesn't know says "Not found". On a phone the table scrolls sideways with the ticker column fixed.
- **Signed in, changing holdings:** in an account's tab, an **Add holding** form above the table (Ticker, Shares, Avg cost per share, **Add holding**), and **Edit** and **Remove** on each row. Edit turns the row's avg cost and shares into fields (**Save**, **Cancel**; Enter saves, Escape cancels). Remove asks once in the row ("Remove KO?" **Remove** / **Keep**, with focus on Keep). Each field's problem shows under it; a failed save shows under the row. Tickers are 1–10 letters and digits with at most one dot (`brk.b` becomes `BRK.B`); shares more than 0 with up to 6 decimals; avg cost from $0 to $1,000,000 ("$58.40" and "1,250" are fine). Adding a ticker the account holds says to use Edit; another account can hold the same one. At most **50 holdings** in an account. A new ticker shows "Next update" until the next morning's fetch (or its price right away if the sample holds it), and "Not found" after it if Massive doesn't know it. Screen readers hear "Added KO to Roth IRA", "Saved" and "Removed".
- **Footer:** "Prices are the previous trading day's close, from Massive. A dividend that isn't announced yet is estimated from the last one. Not financial advice."

The page is static; the browser loads the data from `GET /api/portfolio`, which is always `Cache-Control: private, no-store` (see below), errors included. It answers with your accounts when the request carries a valid session cookie, and the sample otherwise. Every account comes in the one response, so switching tabs asks for nothing.

**Why every response is `private, no-store`:** Cloudflare sits in front of the site, and these responses can hold the owner's holdings or set cookies. Every route answers through `respondPrivate()` or the helpers in `app/api/_lib/` (`portfolioResponse`, `refreshResponse`, `signInResponse`, `callbackResponse`, `signOutResponse`, `holdingsResponse`, `accountsResponse`). `web/tests/api/privateRoutes.test.ts` fails if a route under `app/api/` answers any other way, or has a `GET` without `await connection()` (the build would save it as a static file, the same for everyone).

## Sign-in

Only the owner signs in, with Google; there's one user, and no user accounts or session table. **Sign in** in the status line opens `/sign-in`: one **Sign in with Google** button, a line saying only the owner's account can sign in and that it sets one cookie for 30 days, and a link back to the sample. The page isn't indexed.

| Step | What happens |
|---|---|
| `GET /api/auth/google` | Makes a fresh `state`, `nonce` and PKCE verifier, keeps them in a signed `dc_oauth` cookie (10 minutes, path `/api/auth/google`), and sends you to Google asking only for `openid email` |
| `GET /api/auth/google/callback` | Checks Google's `state` against the cookie (Google isn't asked when it doesn't match), exchanges the code with the client secret and the verifier, checks the ID token's issuer, audience (the client ID), expiry and nonce, then compares the email with `AUTH_ALLOWED_EMAIL` (case doesn't matter; Google must say it's verified). Yes: a signed `dc_session` cookie (30 days, path `/`) and back to `/`. No: the sign-in page with "That Google account can't sign in here" (`?error=not-allowed`) or "Sign-in didn't finish" (`?error=failed`) |
| `POST /api/auth/sign-out` | The **Sign out** form: clears `dc_session` and goes back to `/` (303) |

**Changing holdings:** `PUT /api/holdings` (a JSON body: `accountId`, `ticker`, `shares`, `avgCost`) adds a holding to an account or changes one; `DELETE /api/holdings?account=2&ticker=KO` removes one. **Changing accounts:** `POST /api/accounts` (`name`) adds one, `PUT /api/accounts` (`id`, `name`) renames one, `DELETE /api/accounts?id=2` removes one and its holdings. All answer with the whole portfolio, so the page redraws from one response. All need a valid session (401 otherwise) and an `Origin` header equal to `SITE_URL` (403 otherwise): with the cookie's `SameSite=Lax`, that keeps another site from changing your accounts and holdings. Bad input, a 51st holding, a 6th account, a name that's taken, removing the only account, or an account that's gone is a 400 with the reason. The same rules (`web/lib/holdingInput.ts`, `accountInput.ts`) check the forms before they send.

Both cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when `SITE_URL` is https. They're signed with HMAC-SHA256 (`SESSION_SECRET`): readable, but a changed one is refused. Every request checks the session's signature, its expiry and that its email is still `AUTH_ALLOWED_EMAIL`, so changing either setting signs you out. The ID token comes straight from Google's token endpoint over HTTPS, so its signature isn't checked, as Google's OpenID Connect docs allow. Redirects use `SITE_URL`, not the request's address, which behind Caddy is the app's local one.

## The daily fetch

Once a day, **`dividend-tracker-refresh.timer` at 7:00 AM Eastern** asks the website to fetch the previous trading day's closes and the dividends of every ticker it knows: every account's and the sample's, each ticker once. Nothing calls the API when someone opens a page, so prices are always a day behind (Monday's run gets Friday's close).

The data comes from **Massive** (formerly Polygon.io), on its free plan. A fetch is **2 calls**, whatever the number of holdings (more only if the dividends ever pass 5,000 rows, a page's limit): `/stocks/v1/dividends` with every ticker at once (about 400 days back, including dividends declared but not yet paid), and grouped daily (`/v2/aggs/grouped/…/{date}`), which has every US ticker's close for a day. A weekend day is skipped without a call; a holiday has no results, so the fetch steps back a weekday at a time, at most 5. The free plan allows about 5 calls a minute and answers `429` past that, with no `Retry-After`; the fetch waits a minute and retries, up to 5 times. All of this was checked with a real key on 2026-12-21; the first full fetch stored 6 tickers' closes and 35 dividends in under a second.

Each fetch is saved in one transaction, so a reader never sees half of it. A failed fetch is recorded and leaves the previous day's data in place. A ticker with no close that day is marked `not_found` and keeps its last known price. A second fetch while one is running (started under 30 minutes ago) is refused.

The fetch runs inside the website: `POST /api/refresh` with `Authorization: Bearer <DIVIDENDS_REFRESH_SECRET>`. Caddy answers 404 to that path from outside, so only the server itself can start it. The endpoint answers 200 with the run's summary, 409 if one is running, 502 if the fetch failed (so the systemd job fails too), 401 without the secret and 503 when no secret is configured.

## What's the next dividend

`nextPayout` in `web/core/domain/dividends.ts`, per ticker, with "today" in Eastern time:

| Case | Rule |
|---|---|
| **Announced** | The earliest pay date on or after today. A regular and a special dividend paid the same day are added together. A declared dividend without a pay date yet counts by its ex-dividend date. |
| **Estimated** | Otherwise, the first date expected on or after today, with the latest recurring payment's amount. Dates start from that payment, one period at a time (quarterly: 3 months; monthly: 1; weekly: 7 days). When the ticker was paid around that date a year earlier, the estimate takes that day instead (not for weekly payers, whose weekday would change). Month ends don't drift: Jan 31 monthly gives Feb 28, then Mar 31. |
| **None** | No dividends in the fetched period, only special or irregular ones, or the last payment more than two periods ago (the dividend was probably cut). |

**Why last year's date:** companies don't always pay at even intervals. KO paid on December 15, April 1, July 1 and October 1, so three months after December 15 is the wrong month. Until this change (2026-12-28, [plan](updates/2026-12-28-income-by-month-plan.md)) every estimate was the last payment, one period later.

**The chart** uses the same rule for every payment in its four quarters (`upcomingPayouts`), so a holding's first one is the table's **Next payout**. The one exception is a dividend announced without a pay date: the table says "Not announced", and the chart estimates it. More than a year ahead, the same dates repeat.

Companies announce a dividend 2–6 weeks before paying it, so many holdings show an estimate. On 2026-12-21, the sample's O, VZ and MSFT were announced, KO and JNJ estimated, and BRK.B pays none.

## Database

Everything goes through one port, `DividendStore`, with two ways in. `reading` answers all its questions from one moment. `changing` lets in one change at a time and keeps all of it or none, so a rule such as "at most 5 accounts" can look and then write without another request getting in between. The daily fetch doesn't hold it while waiting for Massive.

There are two stores behind the port, and `web/tests/infrastructure/dividendStore.test.ts` asks the same of both:

- **Postgres**, used when `DIVIDENDS_DATABASE_URL` is set: what the server uses since 2026-12-28. The tables are in `web/database/migrations/`, one numbered file per change; `node database/migrate.mjs` applies each once. To change a table, add a file, never edit one that has run. Shares, costs and amounts are exact decimals (`numeric`), dates are `date`. A change locks the `accounts` table; reading never waits.
- **SQLite**, `dividends.db`, used without that setting. On the server it holds everything up to the switch and is no longer written. It will be removed ([plan](updates/2026-12-28-postgres-plan.md), phase 4).

Both hold the same tables:

| Table | Holds |
|---|---|
| `accounts` | Each account's name. There's always at least one: a new database starts with "Individual Brokerage". A removed account's number is never used again |
| `holdings` | Account, ticker, shares (fractional allowed), average cost per share. A ticker is unique within an account; removing the account removes its holdings |
| `prices` | Each ticker's last known close, its trading day, and `ok` or `not_found` |
| `dividends` | Each ticker's dividends as Massive reports them: ex-dividend, pay and declaration dates, amount per share, frequency, type |
| `refresh_runs` | Each fetch: when it started and finished, tickers fetched, tickers not found, error |

### dividends.db

The website owns this database and brings it up to date when it opens it: the schema is a list of steps (`SCHEMA_STEPS` in `web/infrastructure/sqlite/dividendSchema.ts`), and the file's `PRAGMA user_version` counts the ones it has had. The missing ones run together in one transaction, so a failed upgrade leaves the file as it was. To change the schema, add a step at the end; never edit one that has run on the server. (Inside Past Discounts' website it was kept apart from that site's databases on purpose, so holdings could never reach Past Discounts' public data.) On the server it's `/var/lib/dividend-tracker/data/dividends.db`.

## Files

| File | Purpose |
|---|---|
| `web/core/domain/dividends.ts`, `dates.ts` | Accounts, holdings, dividend records, `nextPayout`, `marketDate`, `normalizeTicker`; the page's math: `portfolioRows` (value, cost, gain/loss, payout), `portfolioTotals`, `forecastMonths` and `payoutMonths` (the chart), and `combinedHoldings` (the accounts added together) |
| `web/core/domain/demoPortfolio.ts` | The sample portfolio's two accounts: KO, JNJ, O (monthly), VZ, MSFT, BRK.B (no dividend) in the first, and KO, O and VZ in the second, with made-up shares and costs |
| `web/core/application/dividendPorts.ts` | `DividendStore` (`reading` and `changing`), `StoreReader`, `StoreWriter`, `MarketData` |
| `web/core/application/dividendUseCases.ts` | `getPortfolio` (the sample for a visitor, the owner's accounts when signed in), `addAccount`, `renameAccount` and `removeAccount` (at most `MAX_ACCOUNTS`, 5), `saveHolding` and `removeHolding` (at most `MAX_HOLDINGS`, 50, in an account), and `refreshMarketData`, built by `makeDividendUseCases` |
| `web/core/application/auth.ts`, `authPorts.ts` | Sign-in: `startSignIn`, `finishSignIn` (state, code exchange, the owner's email), `owner` (who a session cookie belongs to); the `IdentityProvider` and `Signer` ports |
| `web/infrastructure/auth/GoogleIdentity.ts` | Google's sign-in address (PKCE, nonce) and the code exchange with the ID token's checks |
| `web/infrastructure/auth/HmacSigner.ts` | Signs and checks cookie values (HMAC-SHA256, `SESSION_SECRET`) |
| `web/app/api/auth/google/route.ts`, `google/callback/route.ts`, `sign-out/route.ts`, `web/app/api/_lib/auth.ts`, `cookies.ts` | The sign-in routes, their responses, and reading and writing the cookies |
| `web/app/sign-in/page.tsx`, `SignInMessage.tsx` | The sign-in page, and its message for `?error=` |
| `web/app/api/holdings/route.ts`, `web/app/api/_lib/holdings.ts` | `PUT` and `DELETE` for holdings |
| `web/app/api/accounts/route.ts`, `web/app/api/_lib/accounts.ts` | `POST`, `PUT` and `DELETE` for accounts |
| `web/app/api/_lib/ownerRequest.ts` | The checks before any change: the session, then the `Origin` |
| `web/lib/holdingInput.ts` | What a holding may be (`HoldingInput`, `HoldingBody`, `HoldingQuery`, `checkHolding`), for the form and the API |
| `web/lib/accountInput.ts` | What an account may be called, and how a request names one |
| `web/lib/accountTabs.ts` | Which tabs there are, which is open, and where a key or a removal leads |
| `web/core/application/errors.ts` | `InvalidInputError`: a use case's refusal (a 51st holding, a 6th account), answered as a 400 |
| `web/app/_components/AccountTabs.tsx`, `accountsApi.ts` | The tabs, adding, renaming and removing an account, and the browser's calls for them |
| `web/app/_components/HoldingForm.tsx`, `holdingsApi.ts` | The Add form, and the browser's `PUT` and `DELETE` calls |
| `web/app/_components/ownerApi.ts` | `send`: any change, answered with the whole portfolio, and its error messages |
| `web/infrastructure/postgres/PgDividendStore.ts`, `pool.ts` | The Postgres store; its connections (at most 5, 5 seconds per query, read-only outside a change) and how values are read |
| `web/database/migrate.mjs`, `migrations/` | The Postgres tables, and what applies them |
| `web/jobs/fetch-prices.mjs` | Starts the daily fetch, in k3s |
| `web/database/run-sql.mjs` | Runs one file of SQL: the website's rights, in k3s |
| `deploy/k8s/` | How the site will run in k3s (see [The Kubernetes files](#the-kubernetes-files)) |
| `scripts/set-live-version.sh` | Writes the version to run to the branch `live` |
| `web/database/address.mjs` | Checks a database address without ever repeating it: it can hold a password |
| `web/database/copy-from-sqlite.mjs` | The one-time move: copies `dividends.db` into empty tables and compares every row |
| `web/infrastructure/sqlite/SqliteDividendStore.ts`, `dividendSchema.ts` | `dividends.db`, read-write (WAL) |
| `scripts/server-setup.sql`, `web-grants.sql`, `check-rights.sh` | The database and its three accounts, the website's rights, and the check that tries them |
| `web/Dockerfile`, `web/.dockerignore`, `.github/workflows/cd.yml` | How the website becomes a container image, what's kept out of it, and what builds it (see [The container image](#the-container-image)) |
| `web/infrastructure/market/MassiveMarketData.ts` | The Massive client: the two calls, stepping back over holidays, retrying on a 429; the key goes in a header, never in a URL or an error message |
| `web/app/api/refresh/route.ts`, `web/app/api/_lib/refresh.ts` | The refresh endpoint and its secret check (constant-time) |
| `web/app/api/portfolio/route.ts`, `web/app/api/_lib/portfolio.ts` | `GET`: your accounts with a valid session, the sample's otherwise, each with rows, totals and the chart's months (`getPortfolio`), `private, no-store` |
| `web/app/layout.tsx`, `site.module.css`, `page.tsx` | Tab titles, the line back to the portfolio, the footer; the static header |
| `web/app/_components/DividendView.tsx`, `UpcomingDividends.tsx`, `HoldingsTable.tsx`, `dividends.module.css` | The client view, the chart with its payments, and the table |
| `web/lib/payoutMonths.ts` | The chart's quarters, which one is open, the bars' amounts and the columns' names for screen readers |
| `web/lib/dividendText.ts` | The page's words: the status line, the next payout and price cells, where an estimate comes from, the sign-in page's error messages |
| `web/lib/holdingsTable.ts` | Sorting the holdings table |
| `web/lib/routes.ts` | Every page and API path, and the portfolio's address; nothing else writes a path by hand |
| `web/app/api/_lib/respond.ts` | `respondPrivate`: waits for the work, then JSON, `private, no-store`, 400 for bad input, a generic 500 |
| `web/lib/format.ts` | `formatMoney`, `formatSignedMoney`, `formatSignedPercent`, `formatShares`, `formatDayIn`, `formatWholeMoney`, `formatMonth`, `shortMonth` |

Tests: `web/tests/domain/dividends.test.ts`, `demoPortfolio.test.ts`, `web/tests/application/dividendUseCases.test.ts`, `web/tests/infrastructure/dividendStore.test.ts` (both databases), `SqliteDividendStore.test.ts`, `PgDividendStore.test.ts`, `migrate.test.ts`, `copyFromSqlite.test.ts`, `web/tests/jobs/fetchPrices.test.ts`, `MassiveMarketData.test.ts`, `web/tests/application/auth.test.ts`, `web/tests/infrastructure/GoogleIdentity.test.ts`, `HmacSigner.test.ts`, `config.test.ts`, `web/tests/api/refresh.test.ts`, `privateRoutes.test.ts`, `respond.test.ts`, `params.test.ts`, `web/tests/domain/dates.test.ts`, `portfolio.test.ts`, `authRoutes.test.ts`, `cookies.test.ts`, `holdings.test.ts`, `accounts.test.ts`, `web/tests/lib/holdingInput.test.ts`, `accountInput.test.ts`, `accountTabs.test.ts`, `web/tests/lib/dividendText.test.ts`, `payoutMonths.test.ts`, `holdingsTable.test.ts`, `format.test.ts`, `routes.test.ts`, `profile.test.ts`, `links.test.ts` (a path written by hand outside `lib/routes.ts` fails it), and `web/tests/architecture.test.ts`.

**To see it on the PC:** the page reads `dividends.db` in the project folder (see [Run it](#run-it)). Until a refresh has run there, it says "Prices aren't in yet". (On 2026-12-21 a one-off refresh filled the PC's copy with that day's sample data.) To sign in on the PC, put the five sign-in settings in `web/.env.local` with `SITE_URL=http://localhost:3000`, and list `http://localhost:3000/api/auth/google/callback` on the Google client; restart the dev server after changing the file.

## Server

**Live since 2026-12-26.** The old address, `pastdiscounts.com/dividend-calculator`, redirects here.

The site shares one server with the other portfolio projects. The shared base (Caddy's main config, the security headers, the firewall, swap) is in the `carl-castillo-portfolio` repository's `server/` folder; this repository installs only its own parts:

| What | Where |
|---|---|
| Code | `/srv/dividend-tracker`, owned by `deploy` |
| Website | `dividend-tracker-web.service`: `next start` on `127.0.0.1:3001`, as `dividends`, at most 512 MB. On disk it can write `data/` (until SQLite is removed) and nothing else. In its log, "Failed with result" means a real crash (a normal stop exits with 143, which the unit counts as clean), and systemd starts it again after 5 seconds |
| Address | `deploy/dividend-tracker.caddy`, installed to `/etc/caddy/sites/`; answers 404 to `/api/refresh` from outside |
| Daily fetch | `dividend-tracker-refresh.timer`, 7:00 AM Eastern, as a temporary account that has only the refresh secret |
| Backup | `dividend-tracker-backup.timer`, 3:40 AM Eastern, as `dividends-backup`; the newest 7 are kept. Each is a `pg_dump` file, read back before it counts. The same run still backs up the old `dividends.db`, 7 kept apart |
| Data | Database `dividends` on the server's Postgres 18, which listens only on its local socket; backups in `/var/lib/dividend-tracker/backups/`, which the website can't open. The old `data/dividends.db` stays until SQLite is removed |
| Settings | `/etc/dividend-tracker/`, readable by root only: `web.env` (the variables in [Run it](#run-it)), `refresh.env` (`DIVIDENDS_REFRESH_SECRET`, `HEALTHCHECK_REFRESH_URL`), `backup.env` (`HEALTHCHECK_BACKUP_URL`) |

**Who may do what in Postgres.** Each account connects over the socket as the role of the same name, without a password (`scripts/server-setup.sql`, `web-grants.sql`):

| Account | May |
|---|---|
| `dividends-owner` | Own and change the tables. Used only by `deploy.sh`, for the tests and migrations |
| `dividends` (the website) | Read, and change rows: at most 10 connections, 5 seconds a query, read-only unless a transaction asks otherwise. It can't change, empty or drop a table |
| `dividends-backup` | Read everything, change nothing |

None of them can open another project's database, and no other project's account can open this one. `scripts/check-rights.sh` tries all of this on every deploy and stops it if something that should be refused works.

The two `HEALTHCHECK_…` settings are optional healthchecks.io addresses, which email you when a job fails or doesn't run.

| To | Run on the server |
|---|---|
| Set up, or apply a changed unit, setting or Caddy file | `sudo /srv/dividend-tracker/scripts/server-setup.sh` (safe to re-run; keeps your settings) |
| Deploy GitHub's `main` | `/srv/dividend-tracker/scripts/deploy.sh` (tests, builds, updates the tables and checks each account's rights before it restarts the site) |
| Check each account's rights | `/srv/dividend-tracker/scripts/check-rights.sh` (keeps nothing it tries) |
| Look at the data | `sudo -u dividends psql -h /run/postgresql dividends` (read-only unless you ask) |
| Apply an edited `web.env` | `sudo systemctl restart dividend-tracker-web` |
| Fetch prices now | `sudo systemctl start dividend-tracker-refresh` |
| Back up now | `sudo systemctl start dividend-tracker-backup` |
| Read a log | `journalctl -u dividend-tracker-web` (or `-refresh`, `-backup`) |

**Before a deploy that adds a migration**, back up now and check the log names a new file: going back means the old code and that backup.

### The container image

[`.github/workflows/cd.yml`](../.github/workflows/cd.yml) packs the website into a container image. **Nothing runs it yet**: the server is still updated with `deploy.sh`, and GitHub has no login to it. Added 2026-12-31.

| When | What happens |
|---|---|
| A pull request | Builds the image and checks it against an empty Postgres 18. Uploads nothing |
| A push to `main` | The same, then uploads the image it checked to `ghcr.io/senorezi/dividend-tracker-web`, named by the full commit id. There's no `latest`. Then writes that version to the branch `live` (see [The branch live](#the-branch-live)) |

[`web/Dockerfile`](../web/Dockerfile) builds it on Node 22. The site listens on port 3000 inside the container, and doesn't run as root.

- **The image is public, so no settings are in it.** The variables in [Run it](#run-it) are given when it starts. `web/.dockerignore` keeps private files out when it's built on the PC.
- **It needs `DIVIDENDS_DATABASE_URL`.** Without it the site looks for `dividends.db`, which isn't in the image.
- **It can also update the tables:** started with `node database/migrate.mjs` and the owner account's address, it applies the missing migrations and stops. `node database/run-sql.mjs database/web-grants.sql` then sets the website's rights. That file comes from `scripts/`, which is outside `web/`, so the build is given that folder too (`--build-context scripts=scripts`).
- **The accounts in the check are the real ones,** made by `scripts/server-setup.sql` and `web-grants.sql`: `dividends-owner` makes the tables and the site connects as `dividends`. Only the passwords are added, because the container can't use the socket login there.
- **What's checked:** `/api/portfolio` answers, the home page, the sign-in page and a script load, and the site can write. For the last one, the daily fetch is started without Massive's key: it fails, and the failure must be in `refresh_runs`.
- **What isn't:** signing in with Google and a real fetch, because those keys never go to GitHub.
- **`BUILD_STANDALONE`** is set only in the Dockerfile. It makes `next.config.ts` ask Next.js for a self-contained copy of the site (`output: "standalone"`). The server's build doesn't set it, because `next start` doesn't support that output.
- **The upload** uses the token GitHub makes for each run, so there's no password to store. If the first upload says `denied`, re-run the job: that happened to both of Past Discounts' images, while their packages were being created.

### The Kubernetes files

[`deploy/k8s/`](../deploy/k8s/) describes how the site will run in k3s, on a new server. **Nothing uses it yet.** The server's side (accounts, database, secrets, web address, backup) is in the [carl-castillo-infra](https://github.com/senorezi/carl-castillo-infra) repository.

| File | Holds |
|---|---|
| `kustomization.yaml` | The list of files, the namespace, and which version to run (`newTag`, filled in only on the branch `live`) |
| `website.yaml` | The website (a Deployment) and its port (a Service) |
| `price-fetch.yaml` | The daily fetch at 7:00 AM Eastern (a CronJob) |

What happens when a new version arrives:

1. A second copy starts next to the running one. First it updates the tables, then the website's rights, both as `dividends-owner`. The website itself then starts as `dividends`.
2. It counts as working once `/api/portfolio` answers, so it must be able to read the database.
3. Visitors go to the new copy. The old one keeps answering for 5 more seconds, then stops.

If a step fails, the old version keeps running. By then the tables may already have changed, so **a migration must also work with the version before it**.

The daily fetch starts `node jobs/fetch-prices.mjs` from the same image. It waits up to about 5 minutes for the website, asks it once to fetch, and fails if the fetch did. It gets only the refresh secret, and can't reach the database. On the current server `dividend-tracker-refresh.timer` does this; the two must not run for the same database, or the prices are fetched twice.

`website`, `website-settings`, port 30011 and the account numbers 3011 and 3012 are also in carl-castillo-infra: change them in both.

### The branch live

`live` says which version should run on the new server: the files of `deploy/k8s/` with the version filled in, and nothing else. **No server follows it yet.** Only `cd.yml` writes to it, with [`scripts/set-live-version.sh`](../scripts/set-live-version.sh), after the image has passed its checks and is uploaded. `main` stays closed to direct pushes.

- **Each deploy is one commit,** such as "Run 5e1389d: Fetch the prices from a CronJob in k3s", so the branch's history is the list of deploys.
- **To go back,** revert the newest commit on `live`. The next merge into `main` goes live as usual, so also fix or revert the change in `main`.
- **When two merges are close together,** the older one can finish last. The script sees that and leaves the newer version in place.

### Restore a backup

As root. It goes into a new database first, and the old one is renamed, not dropped, so a bad backup costs nothing:

```bash
cd /srv/dividend-tracker
systemctl stop dividend-tracker-web
runuser -u postgres -- psql -d postgres -c 'ALTER DATABASE dividends RENAME TO dividends_before' \
  -c 'REVOKE CONNECT ON DATABASE dividends_before FROM dividends, "dividends-backup"'
scripts/server-setup.sh                                    # makes an empty dividends
runuser -u dividends-owner -- pg_restore --exit-on-error --clean --if-exists -h /run/postgresql -d dividends \
  < /var/lib/dividend-tracker/backups/dividends-<stamp>.dump
runuser -u deploy -- scripts/check-rights.sh
systemctl start dividend-tracker-web
```

Once the site looks right, drop `dividends_before`.

### Going back to SQLite

Only until it's removed. `dividends.db` holds everything up to 9:05 PM on 2026-12-28; **anything changed since would have to be typed in again.** Empty `DIVIDENDS_DATABASE_URL` in `web.env` and restart the website. To restore a SQLite backup, as root (the old files are moved aside together, because a leftover `-wal` file would be applied to the restored database):

```bash
cd /var/lib/dividend-tracker
systemctl stop dividend-tracker-web
mkdir /root/dividends-before-restore && mv data/dividends.db* /root/dividends-before-restore/
gunzip -c backups/dividends-<stamp>.db.gz > data/dividends.db
chown dividends:dividends data/dividends.db && chmod 660 data/dividends.db
systemctl start dividend-tracker-web
```

## History

- **2026-12-21:** built as the **Dividend Calculator**, the second project inside the portfolio site at pastdiscounts.com (phases 1–4 of its plan, deployed the same day).
- **2026-12-25:** renamed the **Dividend Tracker** and moved to this repository, copied from `discount-tracker` at `ad034b2` rather than with its history, which mixes both projects. Pages moved from `/dividend-calculator/…` to `/…`, the API from `/api/dividend-calculator/…` to `/api/…`; the portfolio's header and Projects menu became one line back to the portfolio. Shared pieces were copied and trimmed to what this site uses: the money formats, `respondPrivate`, the settings, the design tokens and the architecture test.
- **2026-12-26:** went live at https://dividends.carlcastillo.dev on its own port, account, database and backup. A one-time script (`scripts/move-from-past-discounts.sh`, in the history at `dc04f45`) stopped the old daily fetch and copied the settings and `dividends.db`: 1 holding, 7 prices, 39 dividends and 5 past fetches, the same counts as before. The old pages redirect here; Past Discounts' copy of the code is removed separately.
- **2026-12-28:** accounts. Until then there was one list of holdings, a ticker could be in it only once, and the page had no tabs. The holdings already there move to the account "Individual Brokerage".
- **2026-12-28, 9:06 PM Eastern:** the data moved from SQLite to Postgres, with the site down for about 2 seconds: 2 accounts, 10 holdings, 7 prices, 39 dividends and 8 fetches, every row compared ([plan and results](updates/2026-12-28-postgres-plan.md)).
