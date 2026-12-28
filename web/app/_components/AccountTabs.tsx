"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { type AccountPortfolio, MAX_ACCOUNTS, type Portfolio } from "@/core/domain/dividends";
import { checkAccountName, MAX_ACCOUNT_NAME } from "@/lib/accountInput";
import { removalQuestion, tabAfterKey, tabAfterRemoval, type TabKey } from "@/lib/accountTabs";
import { deleteAccount, postAccount, putAccount } from "./accountsApi";
import styles from "./dividends.module.css";

/** The panel the tabs switch; the open tab names it. */
export const PANEL_ID = "account-panel";
export const tabId = (key: TabKey) => `account-tab-${key}`;

type Props = {
  accounts: AccountPortfolio[];
  /** Every tab, in order. */
  keys: TabKey[];
  open: TabKey;
  onOpen: (key: TabKey) => void;
  /** Signed in: Add account, and Rename and Remove for the open one. */
  editable: boolean;
  /** The portfolio the API answered with, and the tab to open with it. `added`: it's a new, empty account. */
  onChange: (portfolio: Portfolio, open: TabKey, added?: boolean) => void;
};

/** What's open under the tabs: a name to type, or a removal to confirm. */
type Task = { kind: "add" | "rename"; name: string; error: string | null } | { kind: "remove" } | null;

/** One tab per account, with "All accounts" first once there are two. */
export default function AccountTabs({ accounts, keys, open, onOpen, editable, onChange }: Props) {
  const [task, setTask] = useState<Task>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const list = useRef<HTMLDivElement | null>(null);
  const focusNext = useRef<string | null>(null);

  const account = accounts.find((a) => a.id === open) ?? null;
  const nameOf = (key: TabKey) => (key === "all" ? "All accounts" : accounts.find((a) => a.id === key)?.name);

  // Keep the open tab in view when the row scrolls sideways (a phone, or long names).
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);

  // Focus what the last action asked for, once it's on the page.
  useEffect(() => {
    const target = focusNext.current && document.getElementById(focusNext.current);
    if (!target) return; // not redrawn yet: the next render tries again
    target.focus();
    focusNext.current = null;
  });

  function start(next: Exclude<Task, null>) {
    setFailure(null);
    setTask(next);
    // Removing starts on "Keep", so pressing Enter twice doesn't remove the account.
    focusNext.current = next.kind === "remove" ? "account-keep" : "account-name";
  }

  function cancel() {
    if (!task || busy) return;
    focusNext.current = `account-${task.kind}`;
    setTask(null);
    setFailure(null);
  }

  function openTab(key: TabKey) {
    if (busy) return;
    focusNext.current = null;
    setTask(null);
    setFailure(null);
    onOpen(key);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = tabAfterKey(keys, open, event.key);
    if (next === null || busy) return;
    event.preventDefault();
    openTab(next);
    document.getElementById(tabId(next))?.focus();
  }

  /** Runs a change; a failure keeps what was typed, with the reason under it. */
  async function run(change: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await change();
      setTask(null);
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task || task.kind === "remove") return;
    const check = checkAccountName(task.name);
    if (!check.ok) {
      setTask({ ...task, error: check.error });
      document.getElementById("account-name")?.focus();
      return;
    }
    setTask({ ...task, error: null });
    void run(async () => {
      if (task.kind === "add") {
        const portfolio = await postAccount(check.name);
        onChange(portfolio, portfolio.accounts[portfolio.accounts.length - 1].id, true);
        setAnnouncement(`Added ${check.name}.`);
      } else if (account) {
        onChange(await putAccount(account.id, check.name), account.id);
        setAnnouncement(`Renamed to ${check.name}.`);
        focusNext.current = "account-rename";
      }
    });
  }

  function remove() {
    if (!account) return;
    void run(async () => {
      const next = tabAfterRemoval(accounts, account.id);
      onChange(await deleteAccount(account.id), next);
      setAnnouncement(`Removed ${account.name}.`);
      focusNext.current = tabId(next);
    });
  }

  return (
    <div className={styles.accounts}>
      <div className={styles.tabBar}>
        <div ref={list} role="tablist" aria-label="Accounts" className={styles.tabs}>
          {keys.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={tabId(key)}
              className={styles.tab}
              aria-selected={key === open}
              aria-controls={PANEL_ID}
              tabIndex={key === open ? 0 : -1}
              onClick={() => openTab(key)}
              onKeyDown={onTabKey}
            >
              {nameOf(key)}
            </button>
          ))}
        </div>
        {editable && !task && (
          <div className={styles.accountActions}>
            {accounts.length < MAX_ACCOUNTS ? (
              <button
                type="button"
                id="account-add"
                className={styles.rowActionStrong}
                onClick={() => start({ kind: "add", name: "", error: null })}
              >
                Add account
              </button>
            ) : (
              <span className={styles.accountsFull}>{MAX_ACCOUNTS} accounts, the most you can keep</span>
            )}
            {account && (
              <span className={styles.openActions}>
                <button
                  type="button"
                  id="account-rename"
                  className={styles.rowAction}
                  aria-label={`Rename ${account.name}`}
                  onClick={() => start({ kind: "rename", name: account.name, error: null })}
                >
                  Rename
                </button>
                {accounts.length > 1 && (
                  <button
                    type="button"
                    id="account-remove"
                    className={styles.rowAction}
                    aria-label={`Remove ${account.name}`}
                    onClick={() => start({ kind: "remove" })}
                  >
                    Remove
                  </button>
                )}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Added, Renamed, Removed: for screen readers; the tabs themselves show the change. */}
      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>

      {task && task.kind !== "remove" && (
        <form
          className={styles.accountTask}
          onSubmit={saveName}
          onKeyDown={(e) => {
            if (e.key === "Escape") cancel();
          }}
          noValidate
        >
          <div className={styles.field}>
            <label htmlFor="account-name" className={styles.fieldLabel}>
              {task.kind === "add" ? "New account’s name" : `New name for ${account?.name}`}
            </label>
            <input
              id="account-name"
              className={`${styles.input} ${styles.nameInput}`}
              value={task.name}
              onChange={(e) => setTask({ ...task, name: e.target.value })}
              autoComplete="off"
              maxLength={MAX_ACCOUNT_NAME}
              aria-invalid={task.error ? true : undefined}
              aria-describedby={task.error ? "account-name-error" : undefined}
            />
            {task.error && (
              <p id="account-name-error" className={styles.fieldError}>
                {task.error}
              </p>
            )}
          </div>
          <button type="submit" className={styles.primaryButton} disabled={busy}>
            {busy ? "Saving…" : task.kind === "add" ? "Add" : "Save"}
          </button>
          <button type="button" className={`${styles.rowAction} ${styles.besideField}`} onClick={cancel} disabled={busy}>
            Cancel
          </button>
        </form>
      )}
      {task?.kind === "remove" && account && (
        <div
          className={styles.accountTask}
          role="group"
          aria-labelledby="account-remove-question"
          onKeyDown={(e) => {
            if (e.key === "Escape") cancel();
          }}
        >
          <span id="account-remove-question" className={styles.confirmText}>
            {removalQuestion(account.name, account.rows.length)}
          </span>
          <span>
            <button type="button" className={styles.rowActionStrong} onClick={remove} disabled={busy}>
              {busy ? "Removing…" : "Remove"}
            </button>
            <button
              type="button"
              id="account-keep"
              className={styles.rowAction}
              aria-describedby="account-remove-question"
              onClick={cancel}
              disabled={busy}
            >
              Keep
            </button>
          </span>
        </div>
      )}
      {failure && (
        <p role="alert" className={styles.formError}>
          {failure}
        </p>
      )}
    </div>
  );
}
