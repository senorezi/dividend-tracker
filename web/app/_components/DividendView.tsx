"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Portfolio } from "@/core/domain/dividends";
import { statusLine } from "@/lib/dividendText";
import { PORTFOLIO_API, SIGN_IN_PAGE, SIGN_OUT } from "@/lib/routes";
import HoldingsTable from "./HoldingsTable";
import PayoutChart from "./PayoutChart";
import styles from "./dividends.module.css";

/**
 * Loads the portfolio (never cached: it's the owner's when signed in, the sample otherwise)
 * and shows the chart over the table, under a line saying which one it is.
 */
export default function DividendView() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(PORTFOLIO_API, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        setPortfolio(body as Portfolio);
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, []);

  if (error) return <p className={styles.error}>Couldn&rsquo;t load the portfolio: {error}</p>;
  if (!portfolio) return <p className={styles.empty}>Loading…</p>;

  const status = statusLine(portfolio);
  return (
    <>
      <div className={styles.status}>
        {portfolio.sample ? (
          <p>
            <span className={styles.sample}>Sample portfolio:</span> real prices and dividends, made-up shares and
            costs.{" "}
            <Link className={styles.inlineAction} href={SIGN_IN_PAGE}>
              Sign in
            </Link>
          </p>
        ) : (
          // A plain form: signing out works without JavaScript, and the API answers with a redirect.
          <form className={styles.account} action={SIGN_OUT} method="post">
            <span className={styles.sample}>Your holdings.</span>{" "}
            <button type="submit" className={styles.inlineAction}>
              Sign out
            </button>
          </form>
        )}
        <p className={status.warning ? styles.warning : undefined}>{status.text}</p>
      </div>
      <div className={styles.stack}>
        <PayoutChart points={portfolio.payouts} today={portfolio.today} hasHoldings={portfolio.rows.length > 0} />
        <HoldingsTable
          rows={portfolio.rows}
          totals={portfolio.totals}
          today={portfolio.today}
          editable={!portfolio.sample}
          onChange={setPortfolio}
        />
      </div>
    </>
  );
}
