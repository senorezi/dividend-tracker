# Plan: upcoming dividends by month, with bars that rise

Status (2026-12-28):

| Phase | Status |
|---|---|
| 1 (better estimated dates) | **Live since 2026-12-28** (`e20b5c1`). See [the results](#phase-1-results). |
| 2 (four quarters of payments in the API) | **Live since 2026-12-28** (`e20b5c1`). See [the results](#phases-2-and-3-results). |
| 3 (the new chart, its list and the animation) | **Live since 2026-12-28** (`e20b5c1`). See [the results](#phases-2-and-3-results). |
| 4 (every payment of the quarter at once) | **Live since 2026-12-28** (`41ee414`). See [the results](#phase-4-every-payment-of-the-quarter-at-once). |

Part touched: the website only. No change to the database, the daily fetch, sign-in, the server or the other three sites. Phases 2 and 3 are deployed together.

## Goal

| | Now | After |
|---|---|---|
| The chart | One bar per holding: its next dividend only | One bar per month, a quarter at a time: everything expected that month |
| Looking further ahead | Not possible | Q1 to Q4: this quarter and the next three |
| A holding that pays monthly | Drawn once | Counted in every month it pays |
| The total | Only in the table's last row, for next payouts | At the top of the card, for the quarter shown, with how much of it is announced |
| Which holding pays, and when | Under each bar, where the dates run into each other | A list for the selected month: day, ticker, the math, the amount, announced or estimated |
| When the bars appear | At full height | They rise from the baseline in half a second, as on Past Discounts |
| An estimated date | The last payment, one period later | The same payment's date last year, when there is one |

It joins the two examples the owner gave: the monthly bars, and the list grouped by month.

## What the investigation found

**The labels collide.** Each bar gets at least 64px (`SLOT_PX` in `PayoutChart.tsx`), but "Mar 14, 2027" is wider than that at 12px. The year shows only when it isn't this year's, so it's worst now, at the end of December.

**The chart leaves out most of the income.** `nextPayout` gives one payment per holding. In the sample (All accounts, 2026-12-28), O is drawn once, as $78.23, but pays that every month: $234.70 from January to March.

**Spacing says nothing about time.** Bars sit side by side in date order, so two payments 3 days apart look as far apart as two that are 2 months apart.

**The chart repeats the table.** The Holdings table already has each holding's next payout date and amount, and opens sorted by that date. A total per month isn't anywhere.

**Some estimates land in the wrong month.** Companies don't always pay at even intervals. KO paid on December 15, April 1, July 1 and October 1. "December 15 plus 3 months" gives March 15, while last year's payment was on April 1. A monthly chart makes that mistake much more visible.

Checked on the PC's copy of the sample's 5 paying tickers (35 dividends, fetched for the close of 2026-12-18; it may lag the server), by predicting each payment from the ones before it:

| Rule | Payments it could be tried on | Wrong month |
|---|---|---|
| Last payment + one period (today's rule) | 30 | 2, both KO |
| Same payment last year (new rule) | 7 | 0, and at most 1 day off |
| Today's rule on those same 7 | 7 | 1 (KO) |

That's a small test: only 400 days are kept, so few payments have one a year before them. It also moves money between months: KO's next $95.40 counts in April instead of March.

**No new data is needed.** The daily fetch already brings about 400 days of dividends with their frequency. `getPortfolio` reads them all and keeps only the next one.

**Company names aren't available.** The list in the owner's example has them ("Microsoft"). Neither of the two daily Massive calls returns names, and asking per ticker would break [ADR 0002](../adr/0002-massive-in-two-calls.md). The list shows the math there instead ("$0.98 × 25 shares").

**Recharts isn't needed for this.** With three bars that carry their own values there's no axis, grid or tooltip. Past Discounts' chart is plain HTML and CSS, which is what makes its animation simple. `PayoutChart.tsx` is the only file that uses Recharts, and the script it's in is the page's largest: 149 KB of about 340 KB, compressed (live site, 2026-12-28).

**Checks before any change (2026-12-28):** 270 tests in 33 files pass; the type check and lint are clean.

## Plan

### Phase 1: better estimated dates

`core/domain/dividends.ts` (domain). Works on its own: the table's dates get better even without the new chart.

- An estimate still starts from the latest recurring payment, one period at a time. For each step, if the ticker paid within half a period of that date a year earlier, the estimate takes **last year's day**. Otherwise it stays as today.
- The amount is still the last payment's.
- It's the first such date on or after today. The rule for a dividend that was probably cut (last payment more than two periods ago) doesn't change.
- `basedOn` stays, for the amount. A new `lastYear` holds the pay date a year earlier, or null.

`lib/dividendText.ts`: the table's note becomes "Estimated: a year after the Apr 1 payment, with the Dec 15 payment's amount". Without a payment last year, it keeps today's words. The current chart's tooltip says the same.

**Tests** (`tests/domain/dividends.test.ts`, `tests/lib/dividendText.test.ts`):

- KO's real dates: after December 15, April 1 and not March 15; then July 1 and October 1.
- No payment a year before: today's rule. One more than half a period away is ignored.
- A monthly payer never gets the same day twice. A weekly payer keeps its weekday, so it doesn't use last year's date.
- Late March, with KO's April 1 payment not announced: April 1, not June.
- A payment on February 29 is estimated for February 28 the next year.
- Both wordings of the note.

### Phase 1 results

Built 2026-12-28.

- **What changes on the site:** KO's next payout, in the table and on the current chart, moves from March 15 to April 1, 2027.
- **Tests:** 13 new, in `dividends.test.ts`, `dates.test.ts` and `dividendText.test.ts`. All 283 pass; the type check and lint are clean. The production build wasn't run: no route, setting or server code changed.
- **Different from the plan:** a year-ago payment belongs to the interval it's closest to, rather than "within half a period". Months differ in length, so half a period could give two estimates the same day. Weekly payers don't use the rule.
- **Not checked in a browser.** Only words changed there.

### Phase 2: four quarters of payments

- **`core/domain/dividends.ts` (domain):**
  - `upcomingPayouts(records, today, until)`: every announced payment with a pay date in the window, then estimates after the latest known payment. `nextPayout` and this share one rule, so a holding's first payment here is always the table's **Next payout**.
  - `forecastMonths(dividends, today)`: always `FORECAST_MONTHS` (12) months, four calendar quarters. They start with this quarter while something is still to be paid in it, otherwise with the next one. It's decided once for all accounts, so every tab has the same quarters.
  - `payoutMonths(holdings, dividends, today, months)`: what's expected in each of them. A month without payments is there with 0.
  - Each month: `month` ("2027-01"), `announced`, `estimated`, `total` and its `payments`, by date then ticker. A payment is today's `PayoutPoint`.
  - `payoutPoints` goes away.
- **`core/application/dividendUseCases.ts` (application):** `PortfolioView.payouts` becomes `months`.
- One exception to "first payment = Next payout": a dividend announced without a pay date. The table says "Not announced" and the chart shows it as an estimate. Today the chart leaves it out.

**Tests** (`dividends.test.ts`, `dividendUseCases.test.ts`):

- A monthly payer is in all 12 months, a quarterly one in 4, an annual one in 1.
- Two payments announced ahead aren't also estimated.
- Announced and estimated in the same month add up separately.
- The first quarter: with a payment still to come (today counts), and with none left. Quarters that cross New Year.
- An empty month in the middle, no holdings, and a holding without a dividend.
- **All accounts** equals the accounts added together, month by month.
- The first payment matches `nextPayout` for each sample ticker.

### Phase 3: the chart, the list and the animation

**`UpcomingDividends.tsx`** replaces `PayoutChart.tsx` in `app/_components/`, with its styles in `dividends.module.css`. Top to bottom:

1. **"Upcoming dividends"**, then the quarter's total (24px), then "January to March 2027. $258.38 is announced; the rest repeats each holding's last payment."
2. The key (only the kinds on the chart, as now) and, at the other end of the line, **Q1, Q2, Q3 and Q4**: the segmented toggle already in `DESIGN.md`.
3. **Three bars**, each with its amount above it in whole dollars. Announced is solid at the bottom, estimated is dashed on top of it, with a 2px gap. An empty month has no bar and says "$0".
4. **The selected month's payments:** beside the bars on a wide screen, under them below 760px. The first month with a payment is selected when the page opens or the quarter changes. Clicking a column selects that month.

**The quarters are the calendar's,** this one and the next three. A month of this quarter that's over is dimmed, with no bar, and the line in 1 starts with "From today". When nothing is left to be paid in this quarter, as in late December, they start with the next one. A quarter in the following year says so: in May 2027 they read Q2, Q3, Q4, Q1 2028.

**All four share one scale,** so a bar means the same height in each. Changing the account keeps the quarter and the month, to compare accounts.

**The animation**, the same as Past Discounts' (planned in that repository, `2026-12-28-chart-animation-plan.md`):

- Each bar slides up from behind the baseline at full size, with its amount on top: 500ms, `cubic-bezier(0.16, 1, 0.3, 1)`. Stretching a bar would squash the dashes and the corners.
- All bars start and end together, so taller ones move faster.
- CSS only. With reduced motion the bars appear in place.

| What the visitor does | The bars |
|---|---|
| Opens the page | Rise |
| Opens another account's tab | Rise |
| Picks another quarter | Rise |
| Selects a month | Stay; the list changes at once |
| Adds, edits or removes a holding | Stay, at their new height |

**Accessibility.** The bars are drawn; one button per column is what's clicked or tabbed to, named with its numbers: "March 2027: $156.33, $24.50 announced, $131.83 estimated". `aria-pressed` marks the selected month, and the list's heading is announced when it changes.

**`lib/`** gets the wording and choices that depend on data, so they can be tested: `lib/payoutMonths.ts` (the quarters and their names; the month that opens first; a bar's amount; the line under the total; the column's name for screen readers). Bar amounts are whole dollars, "<$1" for less than a dollar, and with cents when every month is under $10. `chartSummary` goes away; `payoutMath` stays, without the amount.

**Also:** remove Recharts from `package.json`, and `lib/palette.ts`, which only its chart used.

**Tests** (`tests/lib/payoutMonths.test.ts`, `dividendText.test.ts`): the functions above, with all amounts 0, one month only, the quarter we're in, and quarters in the next year. Components have no test runner, so they stay thin.

**Checks in a browser**, if the owner has the dev server running; otherwise the built component in headless Chrome, as for Past Discounts:

- Frames of the animation, normal and with reduced motion.
- Light and dark, at 1440px and 360px.
- 50 holdings, amounts over $10,000, one bar 100 times another, an account with nothing in it.
- Changing tab, quarter and month quickly.

### Phases 2 and 3 results

Built 2026-12-28. In the sample (All accounts), the four quarters of 2027 come to $468.45, $563.85, $563.85 and $659.25.

- **Tests:** 310 in 34 files pass, with new ones in `dividends.test.ts`, `payoutMonths.test.ts` (new), `format.test.ts` and `dividendUseCases.test.ts`. The type check, lint and the production build pass.
- **In a browser:** the real components with the sample's data in headless Chrome, without Next.js itself. The owner's dev server wasn't touched.
- **When the bars rise:** as in the table above, for quarter, account and month. With reduced motion there's no animation. Adding or editing a holding wasn't tried, because the sample can't be edited.
- **How it looks:** at 1440px and 360px, in light and dark. Dashes and corners keep their shape while rising. Also tried: 50 holdings and $450,000 months, a month under $1 beside one of $3,538, everything under $10, an empty account, a holding with no dividend, and the middle of a quarter.
- **Lighter page:** its scripts went from about 340 KB to 220 KB, compressed.
- **Impeccable:** the detector found nothing. `audit` and `polish` were a short check of names for screen readers, both color modes and the phone layout.
- **Different from the plan:** `PayoutPoint` became `Payment`, without the dates only the old tooltip showed. The ex-dividend and announcement dates are still in the table, on hovering over a date. More than a year ahead, an estimate repeats the year before it.
- **Also fixed:** on a phone the whole page scrolled sideways (742px wide at 360px), before this change too. The Holdings table's hidden notes for screen readers stuck out of it; the table's frame now holds them, and only the table scrolls.
- **On the live site:** the same numbers; the bars rise on opening the page and for another quarter or account, not for a month; no sideways scroll at 360px; no page errors.
- **Not checked:** Firefox, Safari, and the owner's own data.

### Phase 4: every payment of the quarter at once

Asked for by the owner on 2026-12-28, after seeing phase 3 live, and built the same day.

| | Phase 3 | Now |
|---|---|---|
| The list | The selected month's payments | All three months', under a heading each, scrolling on its own beside the bars |
| Clicking a month | Shows its payments | Brings them to the top of the list. Nothing is selected at the start |
| A payment's math, "$0.2745 × 200 shares" | Under the ticker | Gone, so each payment is one line |
| The line under the total: the months, and how much is announced | There | Gone. Screen readers still hear which months the total is for |

- **The list is as tall as the total, the key and the bars together,** so the card's height doesn't depend on how many payments there are. On a phone it goes under the bars, at most 360px tall.
- **Month headings stick** to the top of the list while their payments scroll by.
- **Clicking a month moves only the list,** never the page. It glides there, or jumps with reduced motion.
- **Removed with their tests:** `openMonth`, `quarterNote`, `payoutMath` and `formatPerShare`, which nothing uses any more. 303 tests in 34 files pass; the type check and lint are clean.
- **Checked** in headless Chrome with the sample's data, as in phase 3: 1440px and 360px, light and dark, 50 holdings (70 payments in a quarter), an account with none, and the middle of a quarter.

## Design

Impeccable's `critique` on `PayoutChart`, done in one pass rather than with its two separate reviewers, from the code and the owner's screenshot. The detector found nothing. There's no `PRODUCT.md` here. The `dataviz` guide chose the form.

| Finding | Severity | This plan |
|---|---|---|
| Date labels overlap | High | Month names, never more than 3 letters |
| The main question, "how much and when?", needs adding up bars by eye | High | A total, and one number per month |
| Amounts show only on hover, so on a phone they're hidden | High | On the bars and in the list |
| One large payment flattens the rest | Medium | Helped by adding up months; not fully solved |
| Three lines of explanation before the chart | Low | One line, with numbers in it |

**Taken**

- **Bars, not a line:** each month is its own sum, not a trend.
- **One color:** solid and dashed already tell announced from estimated, by the site's own rule.
- **The total at 24px.** `DESIGN.md` allows that size only for a number that's the answer on its surface. This is the site's first.
- **Chart and list side by side** on a wide screen, so the list is in view when a month is clicked and three bars don't get lost across 1,070px.

**Turned down**

- **The list alone** (the first example). It's close to the Holdings table, already sorted by date, and it hides which months are strong. Every month listed at once would also push the table far down.
- **The bars alone** (the second example). They don't say who pays.
- **Bars rising one after another,** and numbers that count up. Slower, and the numbers on the way are false.
- **A dollar axis.** Every bar has its number.
- **A timeline by day.** Payments cluster in the middle of the month, so labels would overlap again.

After building: `audit` and `polish` on the component, then the detector.

## Rollout

Merge and deploy; no migration. A tab left open during the deploy has the old page: saving a holding in it would fail until it's reloaded.

## Docs to update

- `docs/dividend-tracker.md`: Layout (Recharts), What it shows, What's the next dividend (the new date rule), Files, the test list.
- `DESIGN.md`: "Payout bars" becomes "Upcoming dividends"; the 24px exception; a short **Motion** section; "payout chart card" under Layout.
- `web/lib/routes.ts`: a comment that mentions chart points.
- `docs/STATUS.md`: after the deploy.

This repository is public, so the plan, the tests and any screenshots use the sample's numbers, never the owner's holdings.

## Decisions

- **Calendar quarters, Q1 to Q4** (the owner, 2026-12-28). Earlier drafts had six months without a switch, then four months at a time.
- **Always four, starting with this quarter.** Q1 to Q4 of one fixed year would be mostly over by autumn.
- **Twelve months in all.** Past the first months nearly everything is an estimate, and the dashes show it.
- **The current month counts only what's still to come.** Counting what was already paid would assume you held the same shares then.
- **Estimates repeat the last amount.** Funds whose dividend changes every month will be off, more so further out. The dashes and the line under the total say it's an estimate.
- **The table's Next payout and Payout columns stay.**
- **Colors and the key don't change.**

## Open questions

None. On 2026-12-28 the owner said yes to phase 1, chose calendar quarters, and asked for the build.

## Files to change

| File | Change | Phase |
|---|---|---|
| `web/core/domain/dividends.ts` | The date rule; `upcomingPayouts`, `payoutMonths`; `payoutPoints` removed | 1, 2 |
| `web/core/application/dividendUseCases.ts` | `months` instead of `payouts` | 2 |
| `web/lib/dividendText.ts` | The estimate's note; `chartSummary` removed | 1, 3 |
| `web/lib/payoutMonths.ts` | New | 3 |
| `web/lib/format.ts` | Whole dollars for the bars, month names | 3 |
| `web/app/_components/UpcomingDividends.tsx` | New; replaces `PayoutChart.tsx` | 3 |
| `web/app/_components/DividendView.tsx`, `dividends.module.css` | Use it; its styles and animation | 3 |
| `web/lib/palette.ts` | Removed | 3 |
| `web/package.json`, `package-lock.json` | Without Recharts | 3 |
| `web/tests/…` | As listed in each phase | 1–3 |
| `docs/dividend-tracker.md`, `DESIGN.md`, `web/lib/routes.ts`, `docs/STATUS.md` | See above | 1–3 |
