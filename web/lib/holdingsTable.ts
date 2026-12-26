// Sorting the holdings table.

import type { PortfolioRow } from "@/core/domain/dividends";
export type SortDirection = "ascending" | "descending";

export type HoldingSortKey = "ticker" | "avgCost" | "shares" | "price" | "value" | "gain" | "nextPayout" | "payout";

/** Tickers A to Z and payouts soonest first; every other column biggest first. */
export function firstHoldingDirection(key: HoldingSortKey): SortDirection {
  return key === "ticker" || key === "nextPayout" ? "ascending" : "descending";
}

/** A row's value for a column; null sorts last. The next payout sorts by its date. */
function sortValue(row: PortfolioRow, key: HoldingSortKey): string | number | null {
  if (key === "nextPayout") {
    const next = row.next;
    if (!next) return null;
    return next.payDate ?? (next.kind === "announced" ? next.exDate : null);
  }
  return row[key];
}

/** Sorts rows by a column, missing values last either way, ties by ticker. Doesn't change `rows`. */
export function sortHoldings(rows: readonly PortfolioRow[], key: HoldingSortKey, direction: SortDirection): PortfolioRow[] {
  const sign = direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1;
    } else if (x !== y) {
      return sign * (typeof x === "string" ? x.localeCompare(y as string) : x - (y as number));
    }
    return a.ticker.localeCompare(b.ticker);
  });
}
