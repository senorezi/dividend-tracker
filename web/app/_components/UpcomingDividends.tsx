"use client";

import { type CSSProperties, useRef, useState } from "react";
import type { PayoutMonth } from "@/core/domain/dividends";
import type { TabKey } from "@/lib/accountTabs";
import { formatMoney, formatMonth, shortMonth } from "@/lib/format";
import { barLabel, columnName, isOver, openQuarter, quarters } from "@/lib/payoutMonths";
import styles from "./dividends.module.css";

type Props = {
  months: PayoutMonth[];
  today: string;
  /** The open tab: another account's bars are new ones, so they rise. */
  account: TabKey;
  hasHoldings: boolean;
  /** Every account added together, not one of them. */
  combined?: boolean;
};

/**
 * What the holdings are expected to pay, a quarter at a time: a bar per month, beside every payment
 * of the quarter in a list that scrolls on its own. A bar carries its amount, so there's no axis and
 * no tooltip. The bars are drawn; one button per column is what's clicked, tapped or tabbed to, and
 * it brings that month to the top of the list. All four quarters share one scale.
 *
 * A bar rises when it's first drawn (dividends.module.css). The keys decide when that is: another
 * account or quarter brings new bars; choosing a month or changing a holding keeps them.
 */
export default function UpcomingDividends({ months, today, account, hasHoldings, combined = false }: Props) {
  // Kept when the account changes, to compare two accounts' same quarter
  const [chosenQuarter, setChosenQuarter] = useState<string | null>(null);
  // The month clicked, in this account: its column is shaded and its payments come first in view
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const tallest = Math.max(...months.map((m) => m.total));
  if (tallest === 0) {
    return (
      <section className={styles.card} aria-labelledby="upcoming-title">
        <h2 id="upcoming-title" className={styles.cardTitle}>
          Upcoming dividends
        </h2>
        <p className={styles.empty}>
          {hasHoldings
            ? "None of these holdings has a dividend coming."
            : combined
              ? "No holdings yet."
              : "No holdings in this account yet."}
        </p>
      </section>
    );
  }

  const all = quarters(months);
  const quarter = openQuarter(all, chosenQuarter);
  const columnKey = (m: PayoutMonth) => `${account} ${m.month}`;

  function openQuarterAt(key: string) {
    setChosenQuarter(key);
    setChosenMonth(null);
  }

  function goToMonth(m: PayoutMonth) {
    setChosenMonth(columnKey(m));
    const payments = list.current?.querySelector<HTMLElement>(`[data-month="${m.month}"]`);
    // Moves only the list, never the page
    if (payments) list.current?.scrollTo({ top: payments.offsetTop });
  }

  return (
    <section className={`${styles.card} ${styles.upcoming}`} aria-labelledby="upcoming-title">
      <div>
        <h2 id="upcoming-title" className={styles.cardTitle}>
          Upcoming dividends
        </h2>
        <p className={styles.quarterTotal} aria-live="polite">
          {formatMoney(quarter.months.reduce((sum, m) => sum + m.total, 0))}
          <span className={styles.srOnly}> expected, {quarter.name}</span>
        </p>

        <div className={styles.chartControls}>
          <ul className={styles.key} aria-label="Key">
            {months.some((m) => m.announced > 0) && (
              <li>
                <span className={styles.swatch} />
                Announced
              </li>
            )}
            {months.some((m) => m.estimated > 0) && (
              <li>
                <span className={styles.swatch} data-estimated />
                Estimated
              </li>
            )}
          </ul>
          <div className={styles.segmented} role="group" aria-label="Quarter">
            {all.map((q) => (
              <button
                key={q.key}
                type="button"
                aria-pressed={q === quarter}
                aria-label={`${q.label}, ${q.name}`}
                onClick={() => openQuarterAt(q.key)}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.columns}>
          <div className={styles.plot} aria-hidden="true">
            {quarter.months.map((m) => (
              <div
                key={columnKey(m)}
                className={styles.column}
                data-open={columnKey(m) === chosenMonth || undefined}
                style={{ "--value": m.total / tallest } as CSSProperties}
              >
                {!isOver(m, today) && <span className={styles.barValue}>{barLabel(m.total, tallest)}</span>}
                {m.total > 0 && (
                  <span className={styles.bar}>
                    {m.estimated > 0 && <span data-estimated style={{ flexGrow: m.estimated / m.total }} />}
                    {m.announced > 0 && <span style={{ flexGrow: m.announced / m.total }} />}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className={styles.monthLabels} aria-hidden="true">
            {quarter.months.map((m) => (
              <span
                key={m.month}
                data-open={columnKey(m) === chosenMonth || undefined}
                data-over={isOver(m, today) || undefined}
              >
                {shortMonth(m.month)}
              </span>
            ))}
          </div>
          <div className={styles.columnButtons} role="group" aria-label={`Dividends expected, ${quarter.name}`}>
            {quarter.months.map((m) => (
              <button
                key={m.month}
                type="button"
                disabled={isOver(m, today)}
                aria-pressed={columnKey(m) === chosenMonth}
                aria-label={columnName(m, today)}
                onClick={() => goToMonth(m)}
              />
            ))}
          </div>
        </div>
      </div>

      <div className={styles.paymentsSide}>
        {/* A new list per account and quarter, so it starts at the top. Focusable, so arrow keys scroll it. */}
        <div
          key={`${account} ${quarter.key}`}
          ref={list}
          className={styles.paymentsScroll}
          role="region"
          aria-label={`Payments, ${quarter.name}`}
          tabIndex={0}
        >
          {quarter.months
            .filter((m) => !isOver(m, today))
            .map((m) => (
              <div key={m.month} data-month={m.month} className={styles.monthPayments}>
                <h3 className={styles.monthHead}>
                  <span>{formatMonth(m.month)}</span> <span>{formatMoney(m.total)}</span>
                </h3>
                {m.payments.length === 0 ? (
                  <p className={styles.noPayments}>No dividends expected.</p>
                ) : (
                  <ul className={styles.payments}>
                    {m.payments.map((p) => (
                      <li key={`${p.payDate} ${p.ticker}`}>
                        <span className={styles.payDay}>
                          <span className={styles.srOnly}>{shortMonth(p.payDate)} </span>
                          {Number(p.payDate.slice(8))}
                        </span>
                        <span className={styles.payTicker}>{p.ticker}</span>
                        {p.estimated ? (
                          <span className={styles.estimated}>estimated</span>
                        ) : (
                          <span className={styles.payNote}>announced</span>
                        )}
                        <span className={styles.payAmount}>{formatMoney(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
        </div>
      </div>
    </section>
  );
}
