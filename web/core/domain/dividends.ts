// The Dividend Tracker's rules: what a holding is, and when its next dividend
// is paid. Dates are YYYY-MM-DD in the market's time zone (Eastern).
// Designed in docs/updates/2026-12-21-dividend-calculator-plan.md.

import { addDays, localDate } from "./dates";

/** US markets' time zone: "today" and "yesterday's close" are Eastern dates. */
export const MARKET_TIME_ZONE = "America/New_York";

/** The most holdings the page keeps, so the chart and the table stay readable (the fetch is 2 calls at any size). */
export const MAX_HOLDINGS = 50;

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
      /** The payment the estimate repeats. */
      basedOn: { payDate: string; exDate: string };
    };

/** Today's date where the market is. */
export function marketDate(now: Date): string {
  return localDate(now, MARKET_TIME_ZONE);
}

/** "  brk.b " -> "BRK.B", as the API writes tickers. */
export function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

/** A date some months later, kept on its day of the month, or the month's last day (Jan 31 + 1 -> Feb 28). */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/** How to move a payment forward by n periods, for a frequency; null if it has no regular period. */
function periodStep(frequency: number | null): ((day: string, n: number) => string) | null {
  if (frequency === null || frequency <= 0) return null;
  if (12 % frequency === 0) return (day, n) => addMonths(day, (12 / frequency) * n);
  return (day, n) => addDays(day, Math.round(365 / frequency) * n);
}

const RECURRING = new Set(["recurring", null]);

/**
 * The next dividend of one ticker, from its records:
 * - announced: the earliest pay date on or after today (a declared one without a pay
 *   date counts by its ex-dividend date); payments on the same day are added together;
 * - estimated: otherwise the latest recurring payment, moved forward one period at a
 *   time until it's on or after today, with the same amount;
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

  const last = records
    .filter((r) => r.payDate !== null && RECURRING.has(r.distributionType) && periodStep(r.frequency) !== null)
    .sort((a, b) => b.payDate!.localeCompare(a.payDate!))[0];
  if (!last) return null;
  const step = periodStep(last.frequency)!;
  const lastPay = last.payDate!;
  if (step(lastPay, 2) < today) return null;
  let n = 1;
  while (step(lastPay, n) < today) n++;
  return {
    kind: "estimated",
    payDate: step(lastPay, n),
    perShare: last.cashAmount,
    basedOn: { payDate: lastPay, exDate: last.exDividendDate },
  };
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

/** One bar on the chart: a holding's next dividend with a known pay date. */
export type PayoutPoint = {
  ticker: string;
  payDate: string;
  /** Known for an announced dividend; null for an estimate. */
  exDate: string | null;
  perShare: number;
  shares: number;
  amount: number;
  estimated: boolean;
  declaredOn: string | null;
  /** The pay date an estimate repeats. */
  basedOn: string | null;
};

/** What the page shows: the sample or the owner's holdings. */
export type Portfolio = {
  sample: boolean;
  today: string;
  rows: PortfolioRow[];
  totals: PortfolioTotals;
  payouts: PayoutPoint[];
  /** The newest close among the holdings; null before the first fetch. */
  pricesAsOf: string | null;
  lastRun: { startedAt: string; finishedAt: string | null; error: string | null } | null;
};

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

/** The chart's bars: holdings whose next dividend has a pay date, by pay date then ticker. */
export function payoutPoints(rows: readonly PortfolioRow[]): PayoutPoint[] {
  return rows
    .flatMap((r): PayoutPoint[] => {
      const n = r.next;
      if (!n || n.payDate === null || r.payout === null) return [];
      return [
        {
          ticker: r.ticker,
          payDate: n.payDate,
          exDate: n.kind === "announced" ? n.exDate : null,
          perShare: n.perShare,
          shares: r.shares,
          amount: r.payout,
          estimated: n.kind === "estimated",
          declaredOn: n.kind === "announced" ? n.declaredOn : null,
          basedOn: n.kind === "estimated" ? n.basedOn.payDate : null,
        },
      ];
    })
    .sort((a, b) => a.payDate.localeCompare(b.payDate) || a.ticker.localeCompare(b.ticker));
}
