// The chart's choices and words, away from React so they can be tested: its quarters,
// which quarter and month are open, and what a bar says.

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

/** The month chosen, while it's in this quarter; otherwise the first with a payment, or the first still to come. */
export function openMonth(quarter: Quarter, chosen: string | null, today: string): PayoutMonth {
  const ahead = quarter.months.filter((m) => !isOver(m, today));
  return ahead.find((m) => m.month === chosen) ?? ahead.find((m) => m.total > 0) ?? ahead[0] ?? quarter.months[2];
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

/** The line under the quarter's total: which months it counts, and how much is announced. */
export function quarterNote(quarter: Quarter, today: string): string {
  const [first, , last] = quarter.months;
  const running = first.month <= today.slice(0, 7) && today.slice(0, 7) <= last.month;
  const range = running ? `From today to the end of ${formatMonth(last.month)}` : quarter.name;
  const announced = quarter.months.reduce((sum, m) => sum + m.announced, 0);
  const estimated = quarter.months.reduce((sum, m) => sum + m.estimated, 0);
  if (announced === 0 && estimated === 0) return `${range}. No dividends expected.`;
  if (estimated === 0) return `${range}, all of it announced.`;
  if (announced === 0) return `${range}. Not announced yet: it repeats each holding's last payment.`;
  return `${range}. ${formatMoney(announced)} is announced; the rest repeats each holding's last payment.`;
}
