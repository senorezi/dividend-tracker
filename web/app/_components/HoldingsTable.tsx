"use client";

import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Account, MAX_HOLDINGS, type Portfolio, type PortfolioRow, type PortfolioTotals } from "@/core/domain/dividends";
import { nextPayoutCell, priceCell } from "@/lib/dividendText";
import { checkHolding } from "@/lib/holdingInput";
import { formatMoney, formatShares, formatSignedMoney, formatSignedPercent } from "@/lib/format";
import { firstHoldingDirection, type HoldingSortKey, sortHoldings } from "@/lib/holdingsTable";
import type { SortDirection } from "@/lib/holdingsTable";
import HoldingForm from "./HoldingForm";
import { deleteHolding, putHolding } from "./holdingsApi";
import styles from "./dividends.module.css";

const COLUMNS: { key: HoldingSortKey; label: string }[] = [
  { key: "ticker", label: "Ticker" },
  { key: "avgCost", label: "Avg cost" },
  { key: "shares", label: "Shares" },
  { key: "price", label: "Price" },
  { key: "value", label: "Total" },
  { key: "gain", label: "Gain/loss" },
  { key: "nextPayout", label: "Next payout" },
  { key: "payout", label: "Payout" },
];

/** A small drawn triangle for the sorted column; an empty slot of the same size for the others. */
function SortMark({ direction }: { direction: SortDirection | null }) {
  return (
    <svg className={styles.sortMark} width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
      {direction && <path d={direction === "ascending" ? "M4 1.5 7 6.5H1Z" : "M4 6.5 1 1.5h6Z"} fill="currentColor" />}
    </svg>
  );
}

/** "+$120.40 +8.1%", or a dash without a price. */
function Gain({ gain, pct }: { gain: number | null; pct: number | null }) {
  if (gain === null) return <>—</>;
  return (
    <>
      {formatSignedMoney(gain)}
      {pct !== null && <span className={styles.muted}> {formatSignedPercent(pct)}</span>}
    </>
  );
}

type Props = {
  rows: PortfolioRow[];
  totals: PortfolioTotals;
  today: string;
  /** The account to change, when signed in: the Add form above the table, Edit and Remove on each row. */
  account?: Account;
  /** Every account added together: nothing to edit here. */
  combined?: boolean;
  /** The portfolio the API answered with after a change. */
  onChange?: (portfolio: Portfolio) => void;
};

/** A row being edited: its shares and cost as typed, and what's wrong with them. */
type Editing = { ticker: string; shares: string; avgCost: string; errors: { shares?: string; avgCost?: string } };

/** Where focus goes after the table redraws: a row's Edit or Keep button, or the Add form. */
type FocusTarget = { button: "edit" | "keep"; ticker: string } | "add" | null;

/** One row per holding, sortable, with a totals row: the chart's accessible equal. */
export default function HoldingsTable({ rows, totals, today, account, combined = false, onChange }: Props) {
  const editable = account !== undefined;
  const [sort, setSort] = useState<{ key: HoldingSortKey; direction: SortDirection }>({
    key: "nextPayout",
    direction: "ascending",
  });
  const sorted = useMemo(() => sortHoldings(rows, sort.key, sort.direction), [rows, sort]);

  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowFailure, setRowFailure] = useState<{ ticker: string; message: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const focusNext = useRef<FocusTarget>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const addTicker = useRef<HTMLInputElement | null>(null);

  // After each render, move focus where the last action asked (Save, Cancel, Remove,
  // Keep): the button it belongs to exists only once its row has redrawn.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === "add") addTicker.current?.focus();
    else buttons.current.get(`${target.button}:${target.ticker}`)?.focus();
  });
  const setFocusTarget = (target: FocusTarget) => {
    focusNext.current = target;
  };

  const buttonRef = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(key, el);
    else buttons.current.delete(key);
  };

  function changed(portfolio: Portfolio, message: string) {
    onChange?.(portfolio);
    setAnnouncement(message);
  }

  function startEdit(r: PortfolioRow) {
    setConfirming(null);
    setRowFailure(null);
    setEditing({ ticker: r.ticker, shares: String(r.shares), avgCost: String(r.avgCost), errors: {} });
  }

  function cancelEdit() {
    if (!editing) return;
    setFocusTarget({ button: "edit", ticker: editing.ticker });
    setEditing(null);
    setRowFailure(null);
  }

  async function saveEdit() {
    if (!account || !editing || busy) return;
    const check = checkHolding({ ticker: editing.ticker, shares: editing.shares, avgCost: editing.avgCost });
    if (!check.ok) {
      setEditing({ ...editing, errors: { shares: check.errors.shares, avgCost: check.errors.avgCost } });
      document.getElementById(`edit-${check.errors.avgCost ? "avgCost" : "shares"}`)?.focus();
      return;
    }
    setBusy(true);
    setRowFailure(null);
    try {
      changed(await putHolding(account.id, check.holding), `Saved ${editing.ticker}.`);
      setFocusTarget({ button: "edit", ticker: editing.ticker });
      setEditing(null);
    } catch (err) {
      setRowFailure({ ticker: editing.ticker, message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function askRemove(ticker: string) {
    setEditing(null);
    setRowFailure(null);
    setConfirming(ticker);
    // Focus "Keep", so pressing Enter twice doesn't remove the holding.
    setFocusTarget({ button: "keep", ticker });
  }

  function keep(ticker: string) {
    setConfirming(null);
    setFocusTarget({ button: "edit", ticker });
  }

  async function remove(ticker: string) {
    if (!account || busy) return;
    setBusy(true);
    setRowFailure(null);
    try {
      changed(await deleteHolding(account.id, ticker), `Removed ${ticker}.`);
      setConfirming(null);
      setFocusTarget("add");
    } catch (err) {
      setRowFailure({ ticker, message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function onEditKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void saveEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  }

  const columnCount = COLUMNS.length + (editable ? 1 : 0);

  const sortBy = (key: HoldingSortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: firstHoldingDirection(key) },
    );

  return (
    <section className={styles.card} aria-labelledby="holdings-title">
      <h2 id="holdings-title" className={styles.cardTitle}>
        Holdings
      </h2>
      <p className={styles.cardNote}>
        Total and gain/loss use the latest close. Payout is the next dividend times your shares. Click a column to sort
        by it.
        {combined && " Accounts are added together here, with avg cost weighted by shares."}
        {combined && onChange && " To change a holding, open its account."}
      </p>
      {/* Saved, Added, Removed: for screen readers; the table itself shows the change. */}
      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>

      {account &&
        (rows.length >= MAX_HOLDINGS ? (
          <p className={styles.addFull}>
            This account has {MAX_HOLDINGS} holdings, the most it can keep. Remove one to add another.
          </p>
        ) : (
          <HoldingForm account={account} existing={rows.map((r) => r.ticker)} onSaved={changed} tickerRef={addTicker} />
        ))}

      {rows.length === 0 ? (
        <p className={styles.empty}>{editable ? "No holdings yet. Add your first one above." : "No holdings yet."}</p>
      ) : (
        <div className={`${styles.tableWrap} ${styles.cardBody}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                {COLUMNS.map((col) => {
                  const text = col.key === "ticker";
                  const mark = <SortMark direction={sort.key === col.key ? sort.direction : null} />;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={sort.key === col.key ? sort.direction : undefined}
                      className={text ? styles.textCell : undefined}
                    >
                      <button type="button" className={styles.sortButton} onClick={() => sortBy(col.key)}>
                        {/* The mark sits on the outer side, so the label lines up with the column's values. */}
                        {!text && mark}
                        {col.label}
                        {text && mark}
                      </button>
                    </th>
                  );
                })}
                {editable && (
                  <th scope="col">
                    <span className={styles.srOnly}>Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const price = priceCell(r, today);
                const next = nextPayoutCell(r.next, today);
                const edit = editing?.ticker === r.ticker ? editing : null;
                const failure = rowFailure?.ticker === r.ticker ? rowFailure.message : null;
                const messages = [edit?.errors.avgCost, edit?.errors.shares, failure].filter(Boolean);
                return [
                  <tr key={r.ticker} className={edit || confirming === r.ticker ? styles.activeRow : undefined}>
                    <th scope="row" className={styles.textCell}>
                      {r.ticker}
                    </th>
                    <td>
                      {edit ? (
                        <input
                          id="edit-avgCost"
                          className={`${styles.input} ${styles.cellInput}`}
                          aria-label={`Avg cost of ${r.ticker}, per share`}
                          inputMode="decimal"
                          autoComplete="off"
                          value={edit.avgCost}
                          onChange={(e) => setEditing({ ...edit, avgCost: e.target.value })}
                          onKeyDown={onEditKey}
                          aria-invalid={edit.errors.avgCost ? true : undefined}
                          aria-describedby={edit.errors.avgCost ? "edit-avgCost-error" : undefined}
                        />
                      ) : (
                        formatMoney(r.avgCost)
                      )}
                    </td>
                    <td>
                      {edit ? (
                        <input
                          id="edit-shares"
                          className={`${styles.input} ${styles.cellInput}`}
                          aria-label={`Shares of ${r.ticker}`}
                          inputMode="decimal"
                          autoComplete="off"
                          value={edit.shares}
                          onChange={(e) => setEditing({ ...edit, shares: e.target.value })}
                          onKeyDown={onEditKey}
                          aria-invalid={edit.errors.shares ? true : undefined}
                          aria-describedby={edit.errors.shares ? "edit-shares-error" : undefined}
                        />
                      ) : (
                        formatShares(r.shares)
                      )}
                    </td>
                    <td title={price.note ?? undefined} className={r.price === null ? styles.muted : undefined}>
                      {price.text}
                      {/* The note is a hover tooltip for the mouse; screen readers get it as text. */}
                      {price.note && <span className={styles.srOnly}>. {price.note}</span>}
                    </td>
                    <td>{r.value === null ? "—" : formatMoney(r.value)}</td>
                    <td>
                      <Gain gain={r.gain} pct={r.gainPct} />
                    </td>
                    <td title={next.note ?? undefined} className={r.next ? undefined : styles.muted}>
                      {next.date}
                      {next.estimated && <span className={styles.estimated}>estimated</span>}
                      {next.note && <span className={styles.srOnly}>. {next.note}</span>}
                    </td>
                    <td>{r.payout === null ? "—" : formatMoney(r.payout)}</td>
                    {editable && (
                      <td className={styles.actionsCell}>
                        {edit ? (
                          <>
                            <button type="button" className={styles.rowActionStrong} onClick={saveEdit} disabled={busy}>
                              {busy ? "Saving…" : "Save"}
                            </button>
                            <button type="button" className={styles.rowAction} onClick={cancelEdit} disabled={busy}>
                              Cancel
                            </button>
                          </>
                        ) : confirming === r.ticker ? (
                          <>
                            <span className={styles.confirmText}>Remove {r.ticker}?</span>
                            <button
                              type="button"
                              className={styles.rowActionStrong}
                              onClick={() => remove(r.ticker)}
                              disabled={busy}
                            >
                              {busy ? "Removing…" : "Remove"}
                            </button>
                            <button
                              type="button"
                              ref={buttonRef(`keep:${r.ticker}`)}
                              className={styles.rowAction}
                              onClick={() => keep(r.ticker)}
                              disabled={busy}
                            >
                              Keep
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              ref={buttonRef(`edit:${r.ticker}`)}
                              className={styles.rowAction}
                              onClick={() => startEdit(r)}
                              disabled={busy}
                              aria-label={`Edit ${r.ticker}`}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className={styles.rowAction}
                              onClick={() => askRemove(r.ticker)}
                              disabled={busy}
                              aria-label={`Remove ${r.ticker}`}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>,
                  // What's wrong with an edit, or why a change failed, on a line of its own under the row.
                  messages.length > 0 && (
                    <tr key={`${r.ticker}-message`} className={styles.messageRow}>
                      <td colSpan={columnCount}>
                        {edit?.errors.avgCost && <p id="edit-avgCost-error">{edit.errors.avgCost}</p>}
                        {edit?.errors.shares && <p id="edit-shares-error">{edit.errors.shares}</p>}
                        {failure && <p role="alert">{failure}</p>}
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={styles.textCell}>
                  Total
                </th>
                <td />
                <td />
                <td />
                <td>{formatMoney(totals.value)}</td>
                <td>
                  <Gain gain={totals.gain} pct={totals.gainPct} />
                </td>
                <td />
                <td>{formatMoney(totals.nextPayouts)}</td>
                {editable && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {totals.priced < totals.holdings && rows.length > 0 && (
        <p className={styles.footnote}>
          Total and gain/loss count the {totals.priced} of {totals.holdings} holdings with a price.
        </p>
      )}
    </section>
  );
}
