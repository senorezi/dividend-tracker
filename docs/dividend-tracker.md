# Dividend Tracker

Your stock holdings, each one's value, gain or loss, and next dividend, from the previous trading day's close. Visitors see a sample portfolio with real prices and dividends; only the owner signs in, with Google, to see and edit theirs. It will be served at **https://dividends.carlcastillo.dev**; until the cutover it runs inside Past Discounts' website at `pastdiscounts.com/dividend-calculator` (see [Server](#server)).

One of four projects in Carl Castillo's portfolio, each in its own repository. How it was planned and built: [docs/updates/2026-12-21-dividend-calculator-plan.md](updates/2026-12-21-dividend-calculator-plan.md). Why it's built this way: [docs/adr/](adr/).

## Layout

`web/` is the whole application: Next.js 16, React 19, Recharts, and Node's built-in SQLite. It follows clean architecture, and `web/tests/architecture.test.ts` enforces the direction of imports:

| Folder | Holds | May import |
|---|---|---|
| `core/domain/` | The rules: holdings, next payouts, the page's math | Only itself |
| `core/application/` | Use cases and the ports they need | The domain and itself |
| `infrastructure/` | Adapters: SQLite, Massive, Google, cookie signing, settings | `core/`, never `app/` or `composition.ts` |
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
| `DIVIDENDS_DB` | `dividends.db` in the project folder (one up from `web/`) | The database, created on first use |
| `MASSIVE_API_KEY` | none | The daily fetch's key; without it the fetch fails and the rest of the site works |
| `DIVIDENDS_REFRESH_SECRET` | none | What the refresh request must send; without it the refresh endpoint answers 503 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | The Google Cloud **web** client for sign-in |
| `AUTH_ALLOWED_EMAIL` | none | The one Google address that may sign in |
| `SESSION_SECRET` | none | Signs the session cookie; at least 32 characters (`openssl rand -hex 32`). Changing it signs you out |
| `SITE_URL` | `http://localhost:3000` | Where the site is reached: the sign-in's redirect URI is `SITE_URL/api/auth/google/callback`, and redirects after sign-in go here |

Sign-in stays off (the sign-in page says "Sign-in isn't set up on this server yet", and everyone sees the sample) until all four of `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAIL` and `SESSION_SECRET` are set.

## Tests

From `web/`:

```powershell
npm test               # unit, route and architecture tests (vitest)
npx next typegen       # once, and after adding a page: the route types tsc needs
npx tsc --noEmit       # type check
npm run lint
npm run build          # production build
```

CI (`.github/workflows/ci.yml`) runs all of them on every push, and ShellCheck on `scripts/`. On Windows, run `npm test` from a terminal whose path starts with a capital `C:`; from `c:\...` (VS Code sometimes opens folders that way) vitest loads itself twice and every suite fails with "Cannot read properties of undefined (reading 'config')".

## What it shows

`/`:

- **Header:** the title, one line on what it shows, then a status line: "Sample portfolio: real prices and dividends, made-up shares and costs. Sign in" (signed out) or "Your holdings. Sign out" (signed in), and which close the prices are from ("Prices as of close Fri, Dec 18."). When the latest fetch failed, or the prices are more than 4 days old, the line says so in Ink and weight 500 (not red: Alert Red is under 4.5:1 as small text).
- **Next dividend payouts:** a bar chart, one bar per holding whose next dividend has a pay date, in pay-date order: the ticker and the date under each bar, the dollar payout (dividend per share × shares) as its height. Announced dividends are solid bars in line color 1; estimates are dashed outlines with a light fill, the site's mark for a guess, with a key above the chart. Hover or keyboard focus shows the date, "$0.2745 × 200 shares = $54.90", and when it was announced and the ex-dividend date (or which payment an estimate repeats). With more than about 12 bars, the chart scrolls sideways.
- **Holdings:** a table, one row per ticker: Ticker, Avg cost, Shares, Price, Total, Gain/loss (dollars, then percent, with + or −, no red or green), Next payout (with a dashed **estimated** tag on estimates), Payout. Sorted by next payout when the page opens; click a heading to sort by it, again to reverse; missing values stay last. A totals row adds Total, Gain/loss and Payout. A price that isn't in yet says "Next update", and a ticker the market data doesn't know says "Not found". On a phone the table scrolls sideways with the ticker column fixed.
- **Signed in, changing holdings:** an **Add holding** form above the table (Ticker, Shares, Avg cost per share, **Add holding**), and **Edit** and **Remove** on each row. Edit turns the row's avg cost and shares into fields (**Save**, **Cancel**; Enter saves, Escape cancels). Remove asks once in the row ("Remove KO?" **Remove** / **Keep**, with focus on Keep). Each field's problem shows under it; a failed save shows under the row. Tickers are 1–10 letters and digits with at most one dot (`brk.b` becomes `BRK.B`); shares more than 0 with up to 6 decimals; avg cost from $0 to $1,000,000 ("$58.40" and "1,250" are fine). Adding a ticker you hold says to use Edit. At most **50 holdings**. A new ticker shows "Next update" until the next morning's fetch (or its price right away if the sample holds it), and "Not found" after it if Massive doesn't know it. Screen readers hear "Added", "Saved" and "Removed".
- **Footer:** "Prices are the previous trading day's close, from Massive. A dividend that isn't announced yet is estimated from the last one. Not financial advice."

The page is static; the browser loads the data from `GET /api/portfolio`, which is always `Cache-Control: private, no-store` (see below), errors included. It answers with your holdings when the request carries a valid session cookie, and the sample otherwise.

**Why every response is `private, no-store`:** Cloudflare sits in front of the site, and these responses can hold the owner's holdings or set cookies. Every route answers through `respondPrivate()` or the helpers in `app/api/_lib/` (`portfolioResponse`, `refreshResponse`, `signInResponse`, `callbackResponse`, `signOutResponse`). `web/tests/api/privateRoutes.test.ts` fails if a route under `app/api/` answers any other way, or has a `GET` without `await connection()` (the build would save it as a static file, the same for everyone).

## Sign-in

Only the owner signs in, with Google; there's one user and no accounts or session table. **Sign in** in the status line opens `/sign-in`: one **Sign in with Google** button, a line saying only the owner's account can sign in and that it sets one cookie for 30 days, and a link back to the sample. The page isn't indexed.

| Step | What happens |
|---|---|
| `GET /api/auth/google` | Makes a fresh `state`, `nonce` and PKCE verifier, keeps them in a signed `dc_oauth` cookie (10 minutes, path `/api/auth/google`), and sends you to Google asking only for `openid email` |
| `GET /api/auth/google/callback` | Checks Google's `state` against the cookie (Google isn't asked when it doesn't match), exchanges the code with the client secret and the verifier, checks the ID token's issuer, audience (the client ID), expiry and nonce, then compares the email with `AUTH_ALLOWED_EMAIL` (case doesn't matter; Google must say it's verified). Yes: a signed `dc_session` cookie (30 days, path `/`) and back to `/`. No: the sign-in page with "That Google account can't sign in here" (`?error=not-allowed`) or "Sign-in didn't finish" (`?error=failed`) |
| `POST /api/auth/sign-out` | The **Sign out** form: clears `dc_session` and goes back to `/` (303) |

**Changing holdings:** `PUT /api/holdings` (a JSON body: `ticker`, `shares`, `avgCost`) adds a holding or changes one; `DELETE /api/holdings?ticker=KO` removes one. Both answer with the whole portfolio, so the page redraws from one response. They need a valid session (401 otherwise) and an `Origin` header equal to `SITE_URL` (403 otherwise): with the cookie's `SameSite=Lax`, that keeps another site from changing your holdings. Bad input, or a 51st holding, is a 400 with the reason. The same rules (`web/lib/holdingInput.ts`) check the form before it sends.

Both cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when `SITE_URL` is https. They're signed with HMAC-SHA256 (`SESSION_SECRET`): readable, but a changed one is refused. Every request checks the session's signature, its expiry and that its email is still `AUTH_ALLOWED_EMAIL`, so changing either setting signs you out. The ID token comes straight from Google's token endpoint over HTTPS, so its signature isn't checked, as Google's OpenID Connect docs allow. Redirects use `SITE_URL`, not the request's address, which behind Caddy is the app's local one.

## The daily fetch

Once a day, **`dividend-tracker-refresh.timer` at 7:00 AM Eastern** asks the website to fetch the previous trading day's closes and the dividends of every ticker it knows: your holdings and the sample's. Nothing calls the API when someone opens a page, so prices are always a day behind (Monday's run gets Friday's close).

The data comes from **Massive** (formerly Polygon.io), on its free plan. A fetch is **2 calls**, whatever the number of holdings: `/stocks/v1/dividends` with every ticker at once (about 400 days back, including dividends declared but not yet paid), and grouped daily (`/v2/aggs/grouped/…/{date}`), which has every US ticker's close for a day. A weekend day is skipped without a call; a holiday has no results, so the fetch steps back a weekday at a time, at most 5. The free plan allows about 5 calls a minute and answers `429` past that, with no `Retry-After`; the fetch waits a minute and retries, up to 5 times. All of this was checked with a real key on 2026-12-21; the first full fetch stored 6 tickers' closes and 35 dividends in under a second.

Each fetch is saved in one transaction, so a reader never sees half of it. A failed fetch is recorded and leaves the previous day's data in place. A ticker with no close that day is marked `not_found` and keeps its last known price. A second fetch while one is running (started under 30 minutes ago) is refused.

The fetch runs inside the website: `POST /api/refresh` with `Authorization: Bearer <DIVIDENDS_REFRESH_SECRET>`. Caddy answers 404 to that path from outside, so only the server itself can start it. The endpoint answers 200 with the run's summary, 409 if one is running, 502 if the fetch failed (so the systemd job fails too), 401 without the secret and 503 when no secret is configured.

## What's the next dividend

`nextPayout` in `web/core/domain/dividends.ts`, per ticker, with "today" in Eastern time:

| Case | Rule |
|---|---|
| **Announced** | The earliest pay date on or after today. A regular and a special dividend paid the same day are added together. A declared dividend without a pay date yet counts by its ex-dividend date. |
| **Estimated** | Otherwise, the latest recurring payment moved forward one period at a time (quarterly: 3 months; monthly: 1; weekly: 7 days) until it's on or after today, with the same amount. Month ends don't drift: Jan 31 monthly gives Feb 28, then Mar 31. |
| **None** | No dividends in the fetched period, only special or irregular ones, or the last payment more than two periods ago (the dividend was probably cut). |

Companies announce a dividend 2–6 weeks before paying it, so many holdings show an estimate. On 2026-12-21, the sample's O, VZ and MSFT were announced, KO and JNJ estimated, and BRK.B pays none.

## dividends.db

The website owns this database and creates its tables on first open (`web/infrastructure/sqlite/dividendSchema.ts`). It's the site's only data, and the website has write access to nothing else. (Inside Past Discounts' website it was kept apart from that site's databases on purpose, so holdings could never reach Past Discounts' public data.) On the server it's `/var/lib/discount-tracker/dividends/dividends.db` until the cutover (see [Server](#server)), then `/var/lib/dividend-tracker/data/dividends.db`.

| Table | Holds |
|---|---|
| `holdings` | Ticker, shares (fractional allowed), average cost per share |
| `prices` | Each ticker's last known close, its trading day, and `ok` or `not_found` |
| `dividends` | Each ticker's dividends as Massive reports them: ex-dividend, pay and declaration dates, amount per share, frequency, type |
| `refresh_runs` | Each fetch: when it started and finished, tickers fetched, tickers not found, error |

## Files

| File | Purpose |
|---|---|
| `web/core/domain/dividends.ts`, `dates.ts` | Holdings, dividend records, `nextPayout`, `marketDate`, `normalizeTicker`; the page's math: `portfolioRows` (value, cost, gain/loss, payout), `portfolioTotals`, `payoutPoints` |
| `web/core/domain/demoPortfolio.ts` | The sample portfolio: KO, JNJ, O (monthly), VZ, MSFT, BRK.B (no dividend), with made-up shares and costs |
| `web/core/application/dividendPorts.ts` | `HoldingsStore`, `MarketDataStore`, `MarketData` |
| `web/core/application/dividendUseCases.ts` | `getPortfolio` (the sample for a visitor, the owner's holdings when signed in), `saveHolding` and `removeHolding` (at most `MAX_HOLDINGS`, 50), and `refreshMarketData`, built by `makeDividendUseCases` |
| `web/core/application/auth.ts`, `authPorts.ts` | Sign-in: `startSignIn`, `finishSignIn` (state, code exchange, the owner's email), `owner` (who a session cookie belongs to); the `IdentityProvider` and `Signer` ports |
| `web/infrastructure/auth/GoogleIdentity.ts` | Google's sign-in address (PKCE, nonce) and the code exchange with the ID token's checks |
| `web/infrastructure/auth/HmacSigner.ts` | Signs and checks cookie values (HMAC-SHA256, `SESSION_SECRET`) |
| `web/app/api/auth/google/route.ts`, `google/callback/route.ts`, `sign-out/route.ts`, `web/app/api/_lib/auth.ts`, `cookies.ts` | The sign-in routes, their responses, and reading and writing the cookies |
| `web/app/sign-in/page.tsx`, `SignInMessage.tsx` | The sign-in page, and its message for `?error=` |
| `web/app/api/holdings/route.ts`, `web/app/api/_lib/holdings.ts` | `PUT` and `DELETE` for holdings: session, `Origin`, input checks |
| `web/lib/holdingInput.ts` | What a holding may be (`HoldingInput`, `TickerQuery`, `checkHolding`), for the form and the API |
| `web/core/application/errors.ts` | `InvalidInputError`: a use case's refusal (a 51st holding), answered as a 400 |
| `web/app/_components/HoldingForm.tsx`, `holdingsApi.ts` | The Add form, and the browser's `PUT` and `DELETE` calls |
| `web/infrastructure/sqlite/SqliteDividendStore.ts`, `dividendSchema.ts` | `dividends.db`, read-write (WAL) |
| `web/infrastructure/market/MassiveMarketData.ts` | The Massive client: the two calls, stepping back over holidays, retrying on a 429; the key goes in a header, never in a URL or an error message |
| `web/app/api/refresh/route.ts`, `web/app/api/_lib/refresh.ts` | The refresh endpoint and its secret check (constant-time) |
| `web/app/api/portfolio/route.ts`, `web/app/api/_lib/portfolio.ts` | `GET`: your holdings with a valid session, the sample otherwise, with rows, totals and chart points (`getPortfolio`), `private, no-store` |
| `web/app/layout.tsx`, `site.module.css`, `page.tsx` | Tab titles, the line back to the portfolio, the footer; the static header |
| `web/app/_components/DividendView.tsx`, `PayoutChart.tsx`, `HoldingsTable.tsx`, `dividends.module.css` | The client view, the bar chart and the table |
| `web/lib/dividendText.ts` | The page's words: the status line, the next payout and price cells, the tooltip math, the chart's screen-reader summary, the sign-in page's error messages |
| `web/lib/holdingsTable.ts` | Sorting the holdings table |
| `web/lib/routes.ts` | Every page and API path, and the portfolio's address; nothing else writes a path by hand |
| `web/app/api/_lib/respond.ts` | `respondPrivate`: JSON, `private, no-store`, 400 for bad input, a generic 500 |
| `web/lib/format.ts` | `formatMoney`, `formatSignedMoney`, `formatSignedPercent`, `formatPerShare`, `formatShares`, `formatDayIn` |

Tests: `web/tests/domain/dividends.test.ts`, `demoPortfolio.test.ts`, `web/tests/application/dividendUseCases.test.ts`, `web/tests/infrastructure/SqliteDividendStore.test.ts`, `MassiveMarketData.test.ts`, `web/tests/application/auth.test.ts`, `web/tests/infrastructure/GoogleIdentity.test.ts`, `HmacSigner.test.ts`, `config.test.ts`, `web/tests/api/refresh.test.ts`, `privateRoutes.test.ts`, `respond.test.ts`, `params.test.ts`, `web/tests/domain/dates.test.ts`, `portfolio.test.ts`, `authRoutes.test.ts`, `cookies.test.ts`, `holdings.test.ts`, `web/tests/lib/holdingInput.test.ts`, `web/tests/lib/dividendText.test.ts`, `holdingsTable.test.ts`, `format.test.ts`, `routes.test.ts`, `profile.test.ts`, `links.test.ts` (a path written by hand outside `lib/routes.ts` fails it), and `web/tests/architecture.test.ts`.

**To see it on the PC:** the page reads `dividends.db` in the project folder (see [Run it](#run-it)). Until a refresh has run there, it says "Prices aren't in yet". (On 2026-12-21 a one-off refresh filled the PC's copy with that day's sample data.) To sign in on the PC, put the five sign-in settings in `web/.env.local` with `SITE_URL=http://localhost:3000`, and list `http://localhost:3000/api/auth/google/callback` on the Google client; restart the dev server after changing the file.

## Server

**Not live yet (2026-12-26): the server files are written, the cutover hasn't run.** The live copy still runs inside Past Discounts' website, at `pastdiscounts.com/dividend-calculator`, with that project's `dividend-refresh.timer`. The steps are in [Cutover](#cutover).

The site shares one server with the other portfolio projects. The shared base (Caddy's main config, the security headers, the firewall, swap) is in the `carl-castillo-portfolio` repository's `server/` folder; this repository installs only its own parts:

| What | Where |
|---|---|
| Code | `/srv/dividend-tracker`, owned by `deploy` |
| Website | `dividend-tracker-web.service`: `next start` on `127.0.0.1:3001`, as `dividends`, at most 512 MB. It can write `data/` and nothing else |
| Address | `deploy/dividend-tracker.caddy`, installed to `/etc/caddy/sites/`; answers 404 to `/api/refresh` from outside |
| Daily fetch | `dividend-tracker-refresh.timer`, 7:00 AM Eastern, as a temporary account that has only the refresh secret |
| Backup | `dividend-tracker-backup.timer`, 3:40 AM Eastern, as `dividends-backup`; the newest 7 are kept |
| Data | `/var/lib/dividend-tracker/data/dividends.db`; backups in `/var/lib/dividend-tracker/backups/`, which the website can't open |
| Settings | `/etc/dividend-tracker/`, readable by root only: `web.env` (the variables in [Run it](#run-it)), `refresh.env` (`DIVIDENDS_REFRESH_SECRET`, `HEALTHCHECK_REFRESH_URL`), `backup.env` (`HEALTHCHECK_BACKUP_URL`) |

The two `HEALTHCHECK_…` settings are optional healthchecks.io addresses, which email you when a job fails or doesn't run.

| To | Run on the server |
|---|---|
| Set up, or apply a changed unit, setting or Caddy file | `sudo /srv/dividend-tracker/scripts/server-setup.sh` (safe to re-run; keeps your settings) |
| Deploy GitHub's `main` | `/srv/dividend-tracker/scripts/deploy.sh` (tests and builds before it restarts the site) |
| Apply an edited `web.env` | `sudo systemctl restart dividend-tracker-web` |
| Fetch prices now | `sudo systemctl start dividend-tracker-refresh` |
| Back up now | `sudo systemctl start dividend-tracker-backup` |
| Read a log | `journalctl -u dividend-tracker-web` (or `-refresh`, `-backup`) |

**Restore a backup**, as root. The old files are moved aside together, because a leftover `-wal` file would be applied to the restored database:

```bash
cd /var/lib/dividend-tracker
systemctl stop dividend-tracker-web
mkdir /root/dividends-before-restore && mv data/dividends.db* /root/dividends-before-restore/
gunzip -c backups/dividends-<stamp>.db.gz > data/dividends.db
chown dividends:dividends data/dividends.db && chmod 660 data/dividends.db
systemctl start dividend-tracker-web
```

### Cutover

1. On the Google web client, add `https://dividends.carlcastillo.dev/api/auth/google/callback` as an allowed redirect.
2. Clone this repository to `/srv/dividend-tracker` as `deploy`, then run `scripts/server-setup.sh`.
3. Run `scripts/move-from-past-discounts.sh`: it copies the Massive and Google settings, stops the old daily fetch and copies `dividends.db`. **From here, don't change holdings on the old site**: they aren't brought over.
4. Run `scripts/deploy.sh`, then check the sample, signing in, saving a holding, a fetch and a backup.
5. In Past Discounts: redirect `/dividend-calculator/*` here, and take `dividend-refresh.timer` out of its `server-setup.sh`, which would otherwise turn the old fetch back on. Its other calculator code goes afterwards.
6. Delete `scripts/move-from-past-discounts.sh`.

To go back before step 5: `sudo systemctl enable --now dividend-refresh.timer`. The old copy and its data are untouched.

## History

- **2026-12-21:** built as the **Dividend Calculator**, the second project inside the portfolio site at pastdiscounts.com (phases 1–4 of its plan, deployed the same day).
- **2026-12-25:** renamed the **Dividend Tracker** and moved to this repository, copied from `discount-tracker` at `ad034b2` rather than with its history, which mixes both projects. Pages moved from `/dividend-calculator/…` to `/…`, the API from `/api/dividend-calculator/…` to `/api/…`; the portfolio's header and Projects menu became one line back to the portfolio. Shared pieces were copied and trimmed to what this site uses: the money formats, `respondPrivate`, the settings, the design tokens and the architecture test.
