"use client";

import { type CSSProperties, useState } from "react";
import type { PayoutMonth } from "@/core/domain/dividends";
import type { TabKey } from "@/lib/accountTabs";
import { payoutMath } from "@/lib/dividendText";
import { formatMoney, formatMonth, shortMonth } from "@/lib/format";
import { barLabel, columnName, isOver, openMonth, openQuarter, quarterNote, quarters } from "@/lib/payoutMonths";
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
 * What the holdings are expected to pay: a bar per month, a quarter at a time, over the chosen
 * month's payments. A bar carries its amount, so there's no axis and no tooltip. The bars are drawn;
 * one button per column is what's clicked, tapped or tabbed to. All four quarters share one scale.
 *
 * A bar rises when it's first drawn (dividends.module.css). The keys decide when that is: another
 * account or quarter brings new bars; choosing a month or changing a holding keeps them.
 */
export default function UpcomingDividends({ months, today, account, hasHoldings, combined = false }: Props) {
  // Kept when the account changes, to compare two accounts' same month
  const [chosenQuarter, setChosenQuarter] = useState<string | null>(null);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);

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
  const open = openMonth(quarter, chosenMonth, today);
  return (
    <section className={styles.card} aria-labelledby="upcoming-title">
      <h2 id="upcoming-title" className={styles.cardTitle}>
        Upcoming dividends
      </h2>
      <p className={styles.quarterTotal}>{formatMoney(quarter.months.reduce((sum, m) => sum + m.total, 0))}</p>
      <p className={styles.cardNote}>{quarterNote(quarter, today)}</p>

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
              onClick={() => setChosenQuarter(q.key)}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.upcoming}>
        <div className={styles.columns}>
          <div className={styles.plot} aria-hidden="true">
            {quarter.months.map((m) => (
              <div
                key={`${account} ${m.month}`}
                className={styles.column}
                data-open={m === open || undefined}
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
              <span key={m.month} data-open={m === open || undefined} data-over={isOver(m, today) || undefined}>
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
                aria-pressed={m === open}
                aria-label={columnName(m, today)}
                onClick={() => setChosenMonth(m.month)}
              />
            ))}
          </div>
        </div>

        <div>
          <h3 className={styles.monthHead} aria-live="polite">
            <span>{formatMonth(open.month)}</span> <span>{formatMoney(open.total)}</span>
          </h3>
          {open.payments.length === 0 ? (
            <p className={styles.noPayments}>No dividends expected.</p>
          ) : (
            <ul className={styles.payments}>
              {open.payments.map((p) => (
                <li key={`${p.payDate} ${p.ticker}`}>
                  <span className={styles.payDay}>
                    <span className={styles.srOnly}>{shortMonth(p.payDate)} </span>
                    {Number(p.payDate.slice(8))}
                  </span>
                  <span className={styles.payTicker}>{p.ticker}</span>
                  <span className={styles.payAmount}>{formatMoney(p.amount)}</span>
                  <span className={styles.payNote}>{payoutMath(p)}</span>
                  <span className={styles.payNote}>
                    {p.estimated ? <span className={styles.estimated}>estimated</span> : "announced"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
