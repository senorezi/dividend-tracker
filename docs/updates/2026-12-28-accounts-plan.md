# Plan: up to 5 named accounts, each a tab with its own holdings

Status (2026-12-28):

| Phase | Status |
|---|---|
| 1 (accounts in the database and the API) | **Deployed 2026-12-28** (commit b9e2372). See [Results](#results). |
| 2 (the tabs: add, rename and remove an account) | **Deployed 2026-12-28** (commit b9e2372). Not yet looked at in a browser. |
| 3 (an "All accounts" tab) | **Deployed 2026-12-28** (commit b9e2372). Not yet looked at in a browser. |

All three phases are deployed together. Parts touched: this repository's website and its database. No change to the server's setup, the daily fetch's schedule, sign-in or the other three sites.

## Goal

| | Now | After |
|---|---|---|
| Holdings | One list | One list per account, such as "Individual Brokerage" and "Roth IRA" |
| The page | One chart, one table | A tab per account; the chart, the table and its totals show the selected account |
| Signed in | Add, edit and remove holdings | Also **Add account** (at most 5), **Rename** and **Remove** |
| The same ticker twice | Refused | Fine in two accounts, each with its own shares and avg cost; still refused twice in one account |
| Visitors | One sample portfolio | A sample with two accounts, so they see the tabs too |

## What the investigation found

**The database allows a ticker only once.** `holdings` has `ticker` as its primary key (`web/infrastructure/sqlite/dividendSchema.ts`). Two accounts can't both hold KO until that key becomes account + ticker, and SQLite can't change a primary key in place, so the table has to be rebuilt.

**There's no upgrade step yet.** The schema is `CREATE TABLE IF NOT EXISTS`, run each time the file opens, which can't change an existing table. The file's version number (`PRAGMA user_version`) is 0 on the PC's copy, so it's free to use for this.

**The rebuild works.** Tried on 2026-12-28 on an in-memory database with made-up rows, on Node 22.14 (SQLite 3.47.2): every row kept its shares, cost and time; the same ticker fit in two accounts; removing an account removed only its holdings; a failure halfway left the old table as it was.

**Going back needs a backup.** In the same trial, today's code couldn't save a holding to the new table ("ON CONFLICT clause does not match any PRIMARY KEY or UNIQUE constraint").

**Editing would leak between tabs.** `HoldingsTable` remembers the row being edited by ticker alone. Start editing KO in one account, switch to another that also holds KO, and Save would write the first account's numbers into the second. The table has to start fresh for each account.

**The daily fetch barely changes.** It asks for each ticker once, whichever accounts hold it. A fetch stays at 2 calls until the dividends pass 5,000 rows, when `MassiveMarketData` already follows the next page. The most possible is 250 tickers plus the sample's 6: about 3,600 rows if all of them paid monthly. The API was checked with 10 tickers in one call (2026-12-21), not with hundreds.

**The backup needs no change.** `scripts/backup-db.sh` copies the whole file and counts `holdings`, which will count every account's.

**Data on 2026-12-28:** the PC's `dividends.db` has 2 holdings, 6 prices (newest close 2026-12-18) and 35 dividends. It lags the server's, which holds the main copy and wasn't read for this plan.

**Checks before any change (2026-12-28):** 177 tests in 26 files pass; the type check and lint are clean.

## Plan

### Phase 1: accounts in the database and the API

After this phase the page looks the same and shows the first account.

1. **`core/domain/dividends.ts` (domain):** an `Account` (`id`, `name`), `MAX_ACCOUNTS` (5) and `normalizeAccountName` (trims, and turns runs of spaces into one). `MAX_HOLDINGS` (50) becomes a limit per account, because it's there to keep one chart and one table readable. `Portfolio` changes shape:

   ```ts
   type AccountPortfolio = { id: number; name: string; rows: PortfolioRow[]; totals: PortfolioTotals; payouts: PayoutPoint[] };
   type Portfolio = { sample: boolean; today: string; accounts: AccountPortfolio[]; pricesAsOf: string | null; lastRun: … };
   ```

   `portfolioRows`, `portfolioTotals`, `payoutPoints` and `nextPayout` stay as they are and run once per account. `pricesAsOf` is the newest close across all accounts.

2. **`core/domain/demoPortfolio.ts` (domain):** `DEMO_ACCOUNTS` replaces `DEMO_HOLDINGS`. "Individual Brokerage" keeps today's six holdings, so a visitor's first view doesn't change. "Roth IRA" holds O, KO and VZ with other made-up shares and costs. No new tickers, so prices are there right away.

3. **`core/application/dividendPorts.ts`, `dividendUseCases.ts` (application):** the `HoldingsStore` port gets `accounts()`, `addAccount`, `renameAccount` and `removeAccount`; its holdings methods take an account id. New use cases `addAccount`, `renameAccount` and `removeAccount` answer with the whole portfolio, as `saveHolding` does. They refuse, with a message the page shows:

   | Refused | Message |
   |---|---|
   | A 6th account | "You can keep up to 5 accounts. Remove one to add another." |
   | A name another account has (case ignored) | "You already have an account named Roth IRA." |
   | Removing the only account | "Keep at least one account. You can rename this one." |
   | A change to an account that's gone (removed in another window) | "That account no longer exists. Reload the page." |

   `refreshMarketData` collects tickers from every account.

4. **`infrastructure/sqlite/` (infrastructure):** the schema gets numbered steps, tracked by `PRAGMA user_version`. Step 1, in one transaction: create `accounts` with one account, rebuild `holdings`, and move every existing holding into that account.

   ```sql
   CREATE TABLE accounts (
     id         INTEGER PRIMARY KEY AUTOINCREMENT,   -- never reused, so an old window can't write to a newer account
     name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
     created_at TEXT NOT NULL
   );
   CREATE TABLE holdings (
     account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
     ticker     TEXT NOT NULL,
     shares     REAL NOT NULL,
     avg_cost   REAL NOT NULL,
     updated_at TEXT NOT NULL,
     PRIMARY KEY (account_id, ticker)
   );
   ```

   A new, empty database goes through the same step, so there's always at least one account and the page needs no "no accounts" state. Tabs are in the order the accounts were added.

5. **`app/api/` (entry points) and `lib/`:**

   | Request | Does |
   |---|---|
   | `POST /api/accounts` (`name`) | Adds an account |
   | `PUT /api/accounts` (`id`, `name`) | Renames one |
   | `DELETE /api/accounts?id=2` | Removes one and its holdings |
   | `PUT /api/holdings` (`accountId`, `ticker`, `shares`, `avgCost`) | As now, in that account |
   | `DELETE /api/holdings?account=2&ticker=KO` | As now, in that account |

   The session check (401) and the `Origin` check (403) move from `_lib/holdings.ts` to a shared `_lib/ownerRequest.ts`, so both routes use the same code. Every answer stays `private, no-store`. `lib/accountInput.ts` holds the name's rule (1 to 30 characters after trimming, no control characters) for the form and the API. `lib/routes.ts` gets `ACCOUNTS_API`.

6. **`DividendView.tsx`** reads `accounts[0]`, and the holdings calls send its id, until phase 2.

**Tests** (written first):

| File | Cases |
|---|---|
| `tests/infrastructure/SqliteDividendStore.test.ts` | A file made with today's schema keeps every holding, in the first account; opening it again changes nothing; a new file has one empty account; a failed upgrade leaves the old file as it was; the same ticker in two accounts; removing an account removes only its holdings; an id isn't reused; prices, dividends and runs survive the upgrade |
| `tests/application/dividendUseCases.test.ts` | Each account gets its own rows, totals and payouts; each refusal in the table above; renaming to the same name in another case; 50 holdings per account, not in total; the fetch asks for a ticker held in two accounts once; a visitor still never reads the owner's accounts or holdings |
| `tests/api/accounts.test.ts` (new) | Add, rename, remove; 400, 401, 403 and 405; `private, no-store` on each |
| `tests/api/holdings.test.ts` | The account id is passed on; a missing or bad one is a 400 |
| `tests/api/privateRoutes.test.ts` | Accepts `accountsResponse` as a private helper |
| `tests/lib/accountInput.test.ts` (new) | Trimming, empty, 30 and 31 characters, control characters |
| `tests/domain/demoPortfolio.test.ts`, `tests/domain/dividends.test.ts`, `tests/lib/routes.test.ts` | Tickers unique within a sample account; the second account adds no new ticker; `normalizeAccountName`; the new path |

### Phase 2: the tabs

1. **`app/_components/AccountTabs.tsx` (new):** the tabs, and when signed in **Add account**, **Rename** and **Remove** (see [Design](#design)). `accountsApi.ts` (new) has the browser's three calls; the shared `send` moves out of `holdingsApi.ts`.
2. **`DividendView.tsx`:** keeps the selected account and passes its rows to `PayoutChart` and `HoldingsTable`. `HoldingsTable` gets `key={account.id}`, so an edit or a half-asked removal never carries over to another account. Column sorting goes back to next payout when you switch.
3. **The address remembers the tab:** `/?account=2`, set with `window.history.replaceState`, which this Next.js version supports. A reload or a bookmark opens the same tab; an unknown id opens the first. The address holds only the number, never the name. The page stays static.
4. **`lib/accountTabs.ts` (new):** which account an address means, which tab an arrow key moves to, and which tab opens after a removal (the one before it, or the first).
5. **Wording:** "Added KO to Roth IRA." for screen readers. The "already in your holdings" message becomes "KO is already in this account. Use Edit to change it."

**Tests:** `tests/lib/accountTabs.test.ts` (new): a missing, unknown and malformed `?account=`; arrow keys wrapping at both ends, Home and End; removing the first, a middle and the last tab. `tests/lib/holdingInput.test.ts`: the new message. Components have no test runner here, so the choices they make live in `lib/`.

**Then:** Impeccable `harden` and `audit` on `AccountTabs`, `polish`, and the detector on the changed files. Screenshots only if your dev server is already running. `npm run build` must still list `/` as static.

### Phase 3: an "All accounts" tab

The first tab once there are two or more accounts: one row per ticker, with shares added up, avg cost weighted by shares, and one payout bar per ticker. It's read-only; editing stays in each account's tab. The merging is a new pure function in `core/domain/dividends.ts`, and nothing new is stored.

**Tests:** `tests/domain/dividends.test.ts`: a ticker in one account and in several, the weighted cost, fractional shares, and totals equal to the sum of the accounts' totals.

## Design

Target: a new `AccountTabs`, between the status line and the chart. This brief follows Impeccable's `shape` guide and `DESIGN.md`. The full critique wasn't run: it needs the running page, and this is a new component.

- **Tabs:** the Job Tracker's look, so the family stays consistent: 14px Pencil Gray labels over a hairline, the selected one Ink, weight 600, with a 2px Ink underline. No new color.
- **They're real tabs** for keyboards and screen readers (`tablist`, `tab`, `tabpanel`): arrow keys move between them, and Tab goes on to the content. The Job Tracker's are links because each opens a page; these switch content in place.
- **Add account** sits right after the last tab, as a quiet text button. It opens a name field in the same place, with **Add** and **Cancel**; Enter saves and Escape cancels. The new account opens at once, with focus on the Ticker field. At 5 accounts, a short note takes the button's place, as the holdings form does at 50.
- **Rename** and **Remove** act on the selected account, at the right end of the row, styled like the table's Edit and Remove. Rename uses the same name field. Remove asks in place, "Remove Roth IRA and its 12 holdings?", with focus on **Keep**, and is hidden while there's only one account.
- **Phones:** the tabs scroll sideways, the selected one stays in view, and the actions go on a line below.
- **An empty account:** the chart says "No holdings in this account yet." and the table "No holdings yet. Add your first one above."
- **Visitors** see the sample's two tabs and no buttons.

Turned down: a pop-up window for the name (`DESIGN.md`: no modals), a color per account (color belongs to the data), an × on each tab (too easy to hit for something that deletes holdings).

Impeccable is installed only in `past-discounts`, so it runs from there. Its automatic design check isn't set up in this repository; the detector is run by hand.

## Results

Built on 2026-12-28, all three phases.

**Checks:** 220 tests in 29 files pass (177 in 26 before); the type check, lint and production build are clean, and `/` is still static. Impeccable's detector found nothing in the six component files it was run on.

**The upgrade, on a copy of the PC's `dividends.db`:** both holdings came through identical. The PC's own file isn't upgraded yet; that happens the next time the site runs here and loads the portfolio.

**Tests added or changed:** `accounts.test.ts`, `accountInput.test.ts` and `accountTabs.test.ts` are new. Cases were added to `dividendUseCases`, `SqliteDividendStore`, `holdings`, `holdingInput`, `routes`, `dividends` and `demoPortfolio`, and `privateRoutes` accepts the new helper.

**Different from the plan:**
- The upgrade is step 2, not 1: step 1 is the first set of tables, so new and old files take the same path. An upgraded file has `user_version` 2.
- With two or more accounts, **All accounts** is the first tab, so it's what opens by default, for visitors too. It shows the same six tickers as before, with the second account's shares added.
- Naming and removing happen on a line under the tabs, not in the row itself, so the tabs don't move.
- The combined average cost isn't rounded, so the combined totals match the accounts' totals.

**Deployed on 2026-12-28,** about 3:25 PM Eastern, after a backup by hand. The upgraded database passed its integrity check, its holdings are identical to the backup's, and prices, dividends and past fetches have the same counts. From outside: `/`, `/?account=2` and `/sign-in` answer 200, the sample has both accounts and the combined view, responses are `private, no-store`, adding an account without signing in is a 401, and the refresh endpoint is still a 404.

**Not done:** looking at the page in a browser, at desktop and phone widths, in light and dark. Impeccable's `harden`, `audit` and `polish` were a read through the code, without screenshots or a scored report, because they need the running site.

## Rollout

Not between 3:30 and 7:30 AM or around 9:30 AM Eastern, when the server's daily jobs run.

1. Before deploying: `sudo systemctl start dividend-tracker-backup`, and check that the log names a new backup. This is the way back.
2. Run `deploy.sh`. The upgrade happens on the first request after the restart, which is the script's own check of `/api/portfolio`. If the upgrade fails, the database stays as it was and the script reports that the site didn't answer.
3. You sign in and check that your holdings are in the first account, then rename it if you like and add the second.

**To go back:** put the old code back and restore the backup from step 1 (the manual's "Restore a backup"). Anything entered after the deploy is lost.

A page left open during the deploy shows an error on its next change until it's reloaded.

## Docs to update

- `docs/dividend-tracker.md`: the opening line; What it shows (tabs, limits, the sample); Changing holdings (the new requests); dividends.db (`accounts`, the new key, the upgrade steps); the daily fetch ("every account's holdings"); Files and the test list; Server (what to do before a deploy that upgrades the database); History. Sign-in says "no accounts", which becomes "no user accounts".
- `DESIGN.md`: a new "Account tabs" component; "Holdings editing".
- `README.md`: the sample and the diagram's requests.
- `docs/STATUS.md`: "No features are planned", the live version.
- `CLAUDE.md`: no rule changes; check the opening line.
- `docs/adr/`: no decision is reversed. 0003 (one owner) and 0004 (SQLite) stand.

## Decisions

- **One response with every account,** rather than a request per tab. It's at most 250 rows, switching is instant, and every change already redraws from one response.
- **SQLite stays.** Past Discounts moved to Postgres, but its plan (2026-12-27) kept this site on SQLite, and this feature doesn't need more.
- **Numbered upgrade steps** with `user_version`, rather than a one-off script, so the server, the PC and a new database all go through the same tested code.
- **50 holdings per account,** not in total.
- **Left out:** moving a holding between accounts, reordering tabs, account types or tax rules. None was asked for; a holding can be removed and added again.

## Answered on 2026-12-28

1. The account holding the current holdings is called **"Individual Brokerage"**.
2. **Yes** to the "All accounts" tab (phase 3).
3. **Yes** to two sample accounts for visitors.

## Files to change

| File | Change |
|---|---|
| `web/core/domain/dividends.ts`, `demoPortfolio.ts` | Accounts, the new `Portfolio` shape, the two-account sample |
| `web/core/application/dividendPorts.ts`, `dividendUseCases.ts` | Account methods and use cases; holdings by account |
| `web/infrastructure/sqlite/dividendSchema.ts`, `SqliteDividendStore.ts` | The upgrade step, `accounts`, holdings by account |
| `web/composition.ts` | The new sample |
| `web/app/api/accounts/route.ts`, `_lib/accounts.ts`, `_lib/ownerRequest.ts` (new) | The accounts route; the shared session and `Origin` checks |
| `web/app/api/holdings/route.ts`, `_lib/holdings.ts` | The account id |
| `web/lib/accountInput.ts`, `accountTabs.ts` (new), `holdingInput.ts`, `routes.ts` | The name's rule, tab logic, the account id, the new path |
| `web/app/_components/AccountTabs.tsx`, `accountsApi.ts` (new) | The tabs and their calls |
| `web/app/_components/DividendView.tsx`, `HoldingsTable.tsx`, `HoldingForm.tsx`, `PayoutChart.tsx`, `holdingsApi.ts`, `dividends.module.css` | The selected account, wording, styles |
| `web/tests/…` | The tests above |
| The docs above | As listed |
