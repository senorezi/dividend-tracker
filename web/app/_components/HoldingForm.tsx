"use client";

import { type FormEvent, type RefObject, useState } from "react";
import type { Account, Portfolio } from "@/core/domain/dividends";
import { checkHolding, type HoldingFields } from "@/lib/holdingInput";
import { putHolding } from "./holdingsApi";
import styles from "./dividends.module.css";

const EMPTY: HoldingFields = { ticker: "", shares: "", avgCost: "" };

const FIELDS: { key: keyof HoldingFields; label: string; hint?: string }[] = [
  { key: "ticker", label: "Ticker" },
  { key: "shares", label: "Shares" },
  { key: "avgCost", label: "Avg cost", hint: "per share, $" },
];

type Props = {
  /** Where the holding goes. */
  account: Account;
  /** Tickers the account holds, so adding one again is caught before it replaces the row. */
  existing: string[];
  onSaved: (portfolio: Portfolio, message: string) => void;
  /** The ticker field, so the table can move focus here after a removal. */
  tickerRef: RefObject<HTMLInputElement | null>;
};

/** "Add holding": three labeled fields and a button above the table. Signed in only. */
export default function HoldingForm({ account, existing, onSaved, tickerRef }: Props) {
  const [fields, setFields] = useState<HoldingFields>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof HoldingFields, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    const check = checkHolding(fields, existing);
    if (!check.ok) {
      setErrors(check.errors);
      // Focus the first field that needs fixing.
      const first = FIELDS.find((f) => check.errors[f.key]);
      if (first) document.getElementById(`add-${first.key}`)?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const portfolio = await putHolding(account.id, check.holding);
      setFields(EMPTY);
      onSaved(portfolio, `Added ${check.holding.ticker} to ${account.name}.`);
      tickerRef.current?.focus();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.addForm} onSubmit={submit} noValidate aria-labelledby="add-holding-title">
      <h3 id="add-holding-title" className={styles.srOnly}>
        Add a holding
      </h3>
      <div className={styles.addFields}>
        {FIELDS.map((f) => {
          const id = `add-${f.key}`;
          const error = errors[f.key];
          return (
            <div key={f.key} className={styles.field}>
              <label htmlFor={id} className={styles.fieldLabel}>
                {f.label}
                {f.hint && <span className={styles.fieldHint}> {f.hint}</span>}
              </label>
              <input
                id={id}
                ref={f.key === "ticker" ? tickerRef : undefined}
                className={`${styles.input} ${f.key === "ticker" ? styles.tickerInput : styles.numberInput}`}
                value={fields[f.key]}
                onChange={(e) => setFields((prev) => ({ ...prev, [f.key]: e.target.value }))}
                inputMode={f.key === "ticker" ? "text" : "decimal"}
                autoCapitalize={f.key === "ticker" ? "characters" : undefined}
                autoComplete="off"
                spellCheck={false}
                maxLength={f.key === "ticker" ? 10 : 20}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
              />
              {error && (
                <p id={`${id}-error`} className={styles.fieldError}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
        <button type="submit" className={styles.primaryButton} disabled={busy}>
          {busy ? "Adding…" : "Add holding"}
        </button>
      </div>
      {failure && (
        <p role="alert" className={styles.formError}>
          {failure}
        </p>
      )}
    </form>
  );
}
