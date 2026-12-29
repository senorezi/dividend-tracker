// The Dividend Tracker's words, written from the data: the status line, the next
// payout and price cells, where an estimate comes from, and a payment's math.

import type { NextPayout, Payment, Portfolio, PortfolioRow } from "@/core/domain/dividends";
import { addDays } from "@/core/domain/dates";
import { formatDayIn, formatMoney, formatPerShare, formatShares } from "@/lib/format";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Prices older than this many days mean the daily updates stopped (a long weekend is 4). */
const STALE_DAYS = 4;
const FETCH_TIME = "each morning at 7:00 AM Eastern";

/** "Dec 18", or "Jan 15, 2027" when it isn't today's year. */
function day(date: string, today: string): string {
  return formatDayIn(date, today.slice(0, 4));
}

/** "Fri, Dec 18", with the year when it isn't today's. */
export function marketDay(date: string, today: string): string {
  return `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${day(date, today)}`;
}

/** Which close the prices are from, and a warning when the daily update failed or stopped. */
export function statusLine(p: Pick<Portfolio, "pricesAsOf" | "lastRun" | "today">): { text: string; warning: boolean } {
  const failed = Boolean(p.lastRun?.error);
  if (p.pricesAsOf === null) {
    return failed
      ? { text: "Prices aren't in yet: the last update failed.", warning: true }
      : { text: `Prices aren't in yet. They're fetched ${FETCH_TIME}.`, warning: false };
  }
  const asOf = `Prices as of close ${marketDay(p.pricesAsOf, p.today)}.`;
  if (failed) return { text: `${asOf} The last update failed, so they may be out of date.`, warning: true };
  if (addDays(p.pricesAsOf, STALE_DAYS) < p.today) return { text: `${asOf} They haven't updated since.`, warning: true };
  return { text: asOf, warning: false };
}

/** Where an estimate comes from: "a year after the Apr 1 payment, with the Dec 15 payment's amount". */
export function estimateBasis(basedOn: string, lastYear: string | null, today: string): string {
  if (lastYear === null) return `the ${day(basedOn, today)} payment, one period later`;
  const date = `a year after the ${day(lastYear, today)} payment`;
  return lastYear === basedOn ? date : `${date}, with the ${day(basedOn, today)} payment's amount`;
}

/** The table's next-payout cell: the date, whether it's an estimate, and what it's based on. */
export function nextPayoutCell(
  next: NextPayout | null,
  today: string,
): { date: string; estimated: boolean; note: string | null } {
  if (!next) return { date: "No dividend", estimated: false, note: null };
  if (next.kind === "estimated") {
    return {
      date: day(next.payDate, today),
      estimated: true,
      note: `Estimated: ${estimateBasis(next.basedOn.payDate, next.lastYear, today)}`,
    };
  }
  if (next.payDate === null) {
    return {
      date: "Not announced",
      estimated: false,
      note: `Ex-dividend ${day(next.exDate, today)}; pay date not announced`,
    };
  }
  const announced = next.declaredOn ? `Announced ${day(next.declaredOn, today)}` : "Announced";
  return { date: day(next.payDate, today), estimated: false, note: `${announced}; ex-dividend ${day(next.exDate, today)}` };
}

/** The table's price cell: the close, or why there isn't one. */
export function priceCell(row: PortfolioRow, today: string): { text: string; note: string | null } {
  if (row.priceStatus === "pending") {
    return { text: "Next update", note: `Prices are fetched ${FETCH_TIME}` };
  }
  if (row.price === null) {
    return { text: "Not found", note: "The market data has no close for this ticker. Check its spelling." };
  }
  if (row.priceStatus === "not_found" && row.priceAsOf) {
    return {
      text: formatMoney(row.price),
      note: `Not in the latest update; this is the close of ${marketDay(row.priceAsOf, today)}`,
    };
  }
  return { text: formatMoney(row.price), note: null };
}

/** "$0.2745 × 200 shares". */
export function payoutMath({ perShare, shares }: Pick<Payment, "perShare" | "shares">): string {
  return `${formatPerShare(perShare)} × ${formatShares(shares)} ${shares === 1 ? "share" : "shares"}`;
}

const SIGN_IN_ERRORS: Record<string, string> = {
  "not-allowed": "That Google account can\u2019t sign in here. Only the owner\u2019s account can.",
  failed: "Sign-in didn\u2019t finish. Please try again.",
  unavailable: "Sign-in isn\u2019t set up on this server yet.",
};

/** The sign-in page's message for ?error=…; null for none or an unknown one (never echoed back). */
export function signInError(code: string | null): string | null {
  return (code && Object.hasOwn(SIGN_IN_ERRORS, code) ? SIGN_IN_ERRORS[code] : null) ?? null;
}
