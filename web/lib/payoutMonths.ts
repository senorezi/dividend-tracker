// The chart's choices and words, away from React so they can be tested: its quarters,
// which one is open, and what a bar says.

import type { PayoutMonth } from "@/core/domain/dividends";
import { formatMoney, formatMonth, formatWholeMoney } from "@/lib/format";

export type Quarter = {
  /** "2027-Q1". */
  key: string;
  /** "Q1", or "Q1 2028" when it isn't in the first one's year. */
  label: string;
  /** "January to March 2027". */
  name: string;
  months: PayoutMonth[];
};

/** Calendar quarters, three months each. The months start with a quarter's first. */
export function quarters(months: readonly PayoutMonth[]): Quarter[] {
  return Array.from({ length: months.length / 3 }, (_, i) => {
    const three = months.slice(i * 3, i * 3 + 3);
    const [year, first] = three[0].month.split("-");
    const q = `Q${Math.ceil(Number(first) / 3)}`;
    return {
      key: `${year}-${q}`,
      label: year === months[0].month.slice(0, 4) ? q : `${q} ${year}`,
      name: `${formatMonth(three[0].month).split(" ")[0]} to ${formatMonth(three[2].month)}`,
      months: three,
    };
  });
}

/** The quarter chosen, or the first when it isn't there. */
export function openQuarter(all: readonly Quarter[], chosen: string | null): Quarter {
  return all.find((q) => q.key === chosen) ?? all[0];
}

/** Whether a month has ended: its payments are in the past, so it has no bar. */
export function isOver({ month }: PayoutMonth, today: string): boolean {
  return month < today.slice(0, 7);
}

/** The amount on a bar, in whole dollars; with cents when even the tallest bar is under $10. */
export function barLabel(total: number, tallest: number): string {
  if (total === 0) return "$0";
  if (tallest < 10) return formatMoney(total);
  return total < 1 ? "<$1" : formatWholeMoney(total);
}

/** A column's name for screen readers: "March 2027: $156.33, $24.50 announced and $131.83 estimated". */
export function columnName(m: PayoutMonth, today: string): string {
  const name = formatMonth(m.month);
  if (isOver(m, today)) return `${name}: over`;
  if (m.total === 0) return `${name}: nothing expected`;
  const kinds =
    m.estimated === 0
      ? "announced"
      : m.announced === 0
        ? "estimated"
        : `${formatMoney(m.announced)} announced and ${formatMoney(m.estimated)} estimated`;
  return `${name}: ${formatMoney(m.total)}, ${kinds}`;
}
