"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Portfolio } from "@/core/domain/dividends";
import { currentTab, type TabKey, tabFromSearch, tabKeys } from "@/lib/accountTabs";
import { statusLine } from "@/lib/dividendText";
import { accountPath, PORTFOLIO_API, SIGN_IN_PAGE, SIGN_OUT } from "@/lib/routes";
import AccountTabs, { PANEL_ID, tabId } from "./AccountTabs";
import HoldingsTable from "./HoldingsTable";
import UpcomingDividends from "./UpcomingDividends";
import styles from "./dividends.module.css";

/**
 * Loads the portfolio (never cached: it's the owner's when signed in, the sample otherwise)
 * and shows a tab per account, each with the chart over the table, under a line saying which
 * portfolio it is. Every account comes in one response, so switching asks for nothing.
 */
export default function DividendView() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [tab, setTab] = useState<TabKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const focusTicker = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(PORTFOLIO_API, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        const loaded = body as Portfolio;
        setPortfolio(loaded);
        setTab(tabFromSearch(window.location.search, tabKeys(loaded.accounts)));
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, []);

  // A new account opens ready for its first holding, once its form is on the page.
  useEffect(() => {
    if (!focusTicker.current) return;
    focusTicker.current = false;
    document.getElementById("add-ticker")?.focus();
  });

  /** Opens a tab and puts it in the address, so a reload or a bookmark comes back to it. */
  function openTab(key: TabKey) {
    setTab(key);
    window.history.replaceState(null, "", accountPath(key));
  }

  function accountsChanged(next: Portfolio, key: TabKey, added = false) {
    setPortfolio(next);
    openTab(key);
    focusTicker.current = added;
  }

  if (error) return <p className={styles.error}>Couldn&rsquo;t load the portfolio: {error}</p>;
  if (!portfolio) return <p className={styles.empty}>Loading…</p>;

  const status = statusLine(portfolio);
  const keys = tabKeys(portfolio.accounts);
  const open = currentTab(keys, tab);
  const account = portfolio.accounts.find((a) => a.id === open);
  const combined = !account;
  const view = account ?? portfolio.combined ?? portfolio.accounts[0];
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
      <AccountTabs
        accounts={portfolio.accounts}
        keys={keys}
        open={open}
        onOpen={openTab}
        editable={!portfolio.sample}
        onChange={accountsChanged}
      />
      <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(open)} className={styles.stack}>
        <UpcomingDividends
          months={view.months}
          today={portfolio.today}
          account={open}
          hasHoldings={view.rows.length > 0}
          combined={combined}
        />
        {/* A table per tab: an edit begun in one account must not carry over to the same ticker in another. */}
        <HoldingsTable
          key={open}
          rows={view.rows}
          totals={view.totals}
          today={portfolio.today}
          account={portfolio.sample ? undefined : account}
          combined={combined}
          onChange={portfolio.sample ? undefined : setPortfolio}
        />
      </div>
    </>
  );
}
