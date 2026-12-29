// The Dividend Tracker's rules: what a holding is, and when its next dividend
// is paid. Dates are YYYY-MM-DD in the market's time zone (Eastern).
// Designed in docs/updates/2026-12-21-dividend-calculator-plan.md.

import { addDays, daysBetween, localDate } from "./dates";

/** US markets' time zone: "today" and "yesterday's close" are Eastern dates. */
export const MARKET_TIME_ZONE = "America/New_York";

/** The most holdings an account keeps, so its chart and table stay readable. */
export const MAX_HOLDINGS = 50;

/** The most accounts, so the tabs fit in a row. */
export const MAX_ACCOUNTS = 5;

/** How far ahead the chart looks: four quarters. */
export const FORECAST_MONTHS = 12;

/** A named group of holdings, such as "Roth IRA": a tab on the page. */
export type Account = { id: number; name: string };

/** An account with what's in it. */
export type AccountHoldings = Account & { holdings: readonly Holding[] };

export type Holding = {
  ticker: string;
  /** Fractional shares allowed. */
  shares: number;
  /** Average cost per share, USD. */
  avgCost: number;
};

/** One dividend as the market-data API reports it. Amounts are per share. */
export type DividendRecord = {
  ticker: string;
  exDividendDate: string;
  /** Null when declared but the pay date isn't known yet. */
  payDate: string | null;
  declarationDate: string | null;
  cashAmount: number;
  /** Payments a year: 1, 2, 3, 4, 12, 24, 52, 104, 365; 0 for irregular. */
  frequency: number | null;
  /** recurring | special | supplemental | irregular | unknown */
  distributionType: string | null;
};

/** The next dividend: announced by the company, or estimated from its last payment. */
export type NextPayout =
  | {
      kind: "announced";
      /** Null when only the ex-dividend date is known. */
      payDate: string | null;
      exDate: string;
      perShare: number;
      declaredOn: string | null;
    }
  | {
      kind: "estimated";
      payDate: string;
      perShare: number;
      /** The latest payment: the estimate repeats its amount. */
      basedOn: { payDate: string; exDate: string };
      /** The payment a year before this one, when the date comes from it; null when it's an even interval. */
      lastYear: string | null;
    };

/** Today's date where the market is. */
export function marketDate(now: Date): string {
  return localDate(now, MARKET_TIME_ZONE);
}

/** "  brk.b " -> "BRK.B", as the API writes tickers. */
export function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

/** "  Roth   IRA " -> "Roth IRA". */
export function normalizeAccountName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** A date some months later, kept on its day of the month, or the month's last day (Jan 31 + 1 -> Feb 28). */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/** Whether a frequency is a whole number of months: annual, quarterly, monthly… */
function paysByMonth(frequency: number | null): frequency is number {
  return frequency !== null && frequency > 0 && 12 % frequency === 0;
}

/** How to move a payment forward by n periods, for a frequency; null if it has no regular period. */
function periodStep(frequency: number | null): ((day: string, n: number) => string) | null {
  if (frequency === null || frequency <= 0) return null;
  if (paysByMonth(frequency)) return (day, n) => addMonths(day, (12 / frequency) * n);
  return (day, n) => addDays(day, Math.round(365 / frequency) * n);
}

const RECURRING = new Set(["recurring", null]);

/**
 * When the nth payment after the latest one is expected. Companies don't always pay at even
 * intervals (KO: December 15, then April 1), so it's the day of the payment a year earlier, when
 * there was one closer to this interval's date than to the one before or after. Otherwise it's
 * the interval's date. Weekly payers keep the interval: a year later is another weekday.
 * More than a year ahead, it's the estimate for a year earlier again.
 */
function estimatedDate(
  last: DividendRecord,
  recurring: readonly DividendRecord[],
  n: number,
): { payDate: string; lastYear: string | null } {
  const step = periodStep(last.frequency)!;
  const even = step(last.payDate!, n);
  if (!paysByMonth(last.frequency)) return { payDate: even, lastYear: null };
  if (n > last.frequency) {
    return { payDate: addMonths(estimatedDate(last, recurring, n - last.frequency).payDate, 12), lastYear: null };
  }
  const [before, after] = [step(last.payDate!, n - 1), step(last.payDate!, n + 1)];
  const [closest] = recurring
    .map((r) => ({ payDate: addMonths(r.payDate!, 12), lastYear: r.payDate! }))
    .filter(({ payDate }) => {
      const off = daysBetween(payDate, even);
      // A tie goes to the earlier interval, so no payment is expected twice.
      return off < daysBetween(payDate, before) && off <= daysBetween(payDate, after);
    })
    .sort((a, b) => daysBetween(a.payDate, even) - daysBetween(b.payDate, even));
  return closest ?? { payDate: even, lastYear: null };
}

/** The payments estimates come from, latest first: regular ones with a pay date. */
function recurringPayments(records: readonly DividendRecord[]): DividendRecord[] {
  return records
    .filter((r) => r.payDate !== null && RECURRING.has(r.distributionType) && periodStep(r.frequency) !== null)
    .sort((a, b) => b.payDate!.localeCompare(a.payDate!));
}

/**
 * The next dividend of one ticker, from its records:
 * - announced: the earliest pay date on or after today (a declared one without a pay
 *   date counts by its ex-dividend date); payments on the same day are added together;
 * - estimated: otherwise the first date expected after the latest recurring payment
 *   (estimatedDate) that's on or after today, with that payment's amount;
 * - null: no records, only special or irregular ones, or the last payment more than
 *   two periods ago (the dividend was probably cut).
 */
export function nextPayout(records: readonly DividendRecord[], today: string): NextPayout | null {
  const when = (r: DividendRecord) => r.payDate ?? r.exDividendDate;
  const upcoming = records.filter((r) => when(r) >= today).sort((a, b) => when(a).localeCompare(when(b)));
  if (upcoming.length > 0) {
    const earliest = upcoming[0];
    const sameDay = upcoming.filter((r) => r.payDate === earliest.payDate && when(r) === when(earliest));
    // A regular and a special dividend paid together: the regular one's dates.
    const lead = sameDay.find((r) => RECURRING.has(r.distributionType)) ?? earliest;
    return {
      kind: "announced",
      payDate: lead.payDate,
      exDate: lead.exDividendDate,
      perShare: round(sameDay.reduce((sum, r) => sum + r.cashAmount, 0)),
      declaredOn: lead.declarationDate,
    };
  }

  const recurring = recurringPayments(records);
  const last = recurring[0];
  if (!last) return null;
  if (periodStep(last.frequency)!(last.payDate!, 2) < today) return null;
  let n = 1;
  while (estimatedDate(last, recurring, n).payDate < today) n++;
  return {
    kind: "estimated",
    ...estimatedDate(last, recurring, n),
    perShare: last.cashAmount,
    basedOn: { payDate: last.payDate!, exDate: last.exDividendDate },
  };
}

/**
 * Every dividend of one ticker from today to a last day, by date: the announced ones, with
 * payments on the same day added together, then estimates after the latest known payment. The
 * first is nextPayout's, except that a dividend announced without a pay date is estimated here.
 */
export function upcomingPayouts(
  records: readonly DividendRecord[],
  today: string,
  until: string,
): { payDate: string; perShare: number; estimated: boolean }[] {
  const announced = new Map<string, number>();
  for (const { payDate, cashAmount } of records) {
    if (payDate === null || payDate < today || payDate > until) continue;
    announced.set(payDate, (announced.get(payDate) ?? 0) + cashAmount);
  }
  const payouts = [...announced].map(([payDate, perShare]) => ({ payDate, perShare: round(perShare), estimated: false }));

  const recurring = recurringPayments(records);
  const last = recurring[0];
  if (last && periodStep(last.frequency)!(last.payDate!, 2) >= today) {
    for (let n = 1; ; n++) {
      const { payDate } = estimatedDate(last, recurring, n);
      if (payDate > until) break;
      if (payDate >= today) payouts.push({ payDate, perShare: last.cashAmount, estimated: true });
    }
  }
  return payouts.sort((a, b) => a.payDate.localeCompare(b.payDate));
}

/** Dividend records grouped by their ticker. */
function byTicker(dividends: readonly DividendRecord[]): Map<string, DividendRecord[]> {
  const groups = new Map<string, DividendRecord[]>();
  for (const d of dividends) groups.set(d.ticker, [...(groups.get(d.ticker) ?? []), d]);
  return groups;
}

/** Sums and products of amounts, without floating-point dust (0.7075 × 100, 0.5 + 1.25). */
function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** A ticker's last known close, as stored. */
export type Quote = { close: number | null; asOf: string | null; status: "ok" | "not_found" };

/** ok; not_found: the latest fetch had none; pending: never fetched (added since the last one). */
export type PriceStatus = "ok" | "not_found" | "pending";

/** One holding with its price and next dividend worked out. Amounts in USD. */
export type PortfolioRow = {
  ticker: string;
  shares: number;
  avgCost: number;
  price: number | null;
  priceAsOf: string | null;
  priceStatus: PriceStatus;
  /** shares × price; null without a price. */
  value: number | null;
  /** shares × average cost. */
  cost: number;
  /** value − cost; null without a price. */
  gain: number | null;
  /** gain as a percentage of cost; null without a price or with a cost of 0. */
  gainPct: number | null;
  next: NextPayout | null;
  /** shares × the next dividend per share. */
  payout: number | null;
};

export type PortfolioTotals = {
  holdings: number;
  /** Holdings with a price: value, cost and gain count only these. */
  priced: number;
  value: number;
  cost: number;
  gain: number;
  gainPct: number | null;
  /** The sum of every holding's next payout. */
  nextPayouts: number;
};

/** One dividend expected from a holding: announced, or estimated. */
export type Payment = {
  ticker: string;
  payDate: string;
  perShare: number;
  shares: number;
  /** shares × perShare. */
  amount: number;
  estimated: boolean;
};

/** One bar on the chart: everything expected in a month, "2027-01". */
export type PayoutMonth = {
  month: string;
  announced: number;
  estimated: number;
  total: number;
  /** By pay date then ticker. */
  payments: Payment[];
};

/** What a tab shows: the table, its totals and the chart's bars, which are the same months in every tab. */
export type PortfolioView = {
  rows: PortfolioRow[];
  totals: PortfolioTotals;
  months: PayoutMonth[];
};

export type AccountPortfolio = Account & PortfolioView;

/** What the page shows: the sample or the owner's accounts. */
export type Portfolio = {
  sample: boolean;
  today: string;
  /** In the order they were added; never empty. */
  accounts: AccountPortfolio[];
  /** The accounts added together, one row per ticker; null with only one account. */
  combined: PortfolioView | null;
  /** The newest close among all the holdings; null before the first fetch. */
  pricesAsOf: string | null;
  lastRun: { startedAt: string; finishedAt: string | null; error: string | null } | null;
};

/**
 * Several accounts as one: a row per ticker, by ticker, with its shares added up and its
 * average cost weighted by them. The cost isn't rounded, so the totals match the accounts'.
 */
export function combinedHoldings(accounts: readonly AccountHoldings[]): Holding[] {
  const sums = new Map<string, { shares: number; cost: number }>();
  for (const h of accounts.flatMap((a) => a.holdings)) {
    const sum = sums.get(h.ticker) ?? { shares: 0, cost: 0 };
    sums.set(h.ticker, { shares: sum.shares + h.shares, cost: sum.cost + h.shares * h.avgCost });
  }
  return [...sums]
    .map(([ticker, { shares, cost }]) => ({ ticker, shares: round(shares), avgCost: cost / shares }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** Each holding's value, gain and next dividend, in the order given. */
export function portfolioRows(
  holdings: readonly Holding[],
  quotes: ReadonlyMap<string, Quote>,
  dividends: readonly DividendRecord[],
  today: string,
): PortfolioRow[] {
  return holdings.map((h) => {
    const quote = quotes.get(h.ticker);
    const price = quote?.close ?? null;
    const cost = round(h.shares * h.avgCost);
    const value = price === null ? null : round(h.shares * price);
    const gain = value === null ? null : round(value - cost);
    const next = nextPayout(
      dividends.filter((d) => d.ticker === h.ticker),
      today,
    );
    return {
      ticker: h.ticker,
      shares: h.shares,
      avgCost: h.avgCost,
      price,
      priceAsOf: quote?.asOf ?? null,
      priceStatus: quote?.status ?? "pending",
      value,
      cost,
      gain,
      gainPct: gain === null || cost === 0 ? null : (gain / cost) * 100,
      next,
      payout: next ? round(h.shares * next.perShare) : null,
    };
  });
}

/** The table's totals: value, cost and gain over holdings with a price; every next payout. */
export function portfolioTotals(rows: readonly PortfolioRow[]): PortfolioTotals {
  const priced = rows.filter((r) => r.value !== null);
  const value = round(priced.reduce((sum, r) => sum + r.value!, 0));
  const cost = round(priced.reduce((sum, r) => sum + r.cost, 0));
  const gain = round(value - cost);
  return {
    holdings: rows.length,
    priced: priced.length,
    value,
    cost,
    gain,
    gainPct: cost === 0 ? null : (gain / cost) * 100,
    nextPayouts: round(rows.reduce((sum, r) => sum + (r.payout ?? 0), 0)),
  };
}

/** The chart's months: this quarter and the next three, or the next four once nothing is left in this one. */
export function forecastMonths(dividends: readonly DividendRecord[], today: string): string[] {
  const quarter = `${today.slice(0, 5)}${String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  const next = addMonths(quarter, 3);
  const left = [...byTicker(dividends).values()].some((records) => upcomingPayouts(records, today, addDays(next, -1)).length > 0);
  return Array.from({ length: FORECAST_MONTHS }, (_, i) => addMonths(left ? quarter : next, i).slice(0, 7));
}

/** The chart's bars: what these holdings are expected to pay in each of the months. */
export function payoutMonths(
  holdings: readonly Holding[],
  dividends: readonly DividendRecord[],
  today: string,
  months: readonly string[],
): PayoutMonth[] {
  const records = byTicker(dividends);
  const until = addDays(addMonths(`${months[months.length - 1]}-01`, 1), -1);
  const payments = holdings
    .flatMap((h) =>
      upcomingPayouts(records.get(h.ticker) ?? [], today, until).map(
        (p): Payment => ({ ticker: h.ticker, shares: h.shares, amount: round(h.shares * p.perShare), ...p }),
      ),
    )
    .sort((a, b) => a.payDate.localeCompare(b.payDate) || a.ticker.localeCompare(b.ticker));
  const sum = (list: readonly Payment[]) => round(list.reduce((total, p) => total + p.amount, 0));
  return months.map((month) => {
    const paid = payments.filter((p) => p.payDate.startsWith(month));
    return {
      month,
      announced: sum(paid.filter((p) => !p.estimated)),
      estimated: sum(paid.filter((p) => p.estimated)),
      total: sum(paid),
      payments: paid,
    };
  });
}
