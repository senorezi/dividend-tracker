// The account tabs' choices, away from React so they can be tested: which tabs there are,
// which one is open, and where a key or a removal leads.

/** An account's id, or "all": the accounts added together. */
export type TabKey = number | "all";

type HasId = { id: number };

/** The tabs, in order: "All accounts" first, once there are two to add together. */
export function tabKeys(accounts: readonly HasId[]): TabKey[] {
  const ids = accounts.map((a) => a.id);
  return ids.length > 1 ? ["all", ...ids] : ids;
}

/** The open tab, or the first when it's gone. */
export function currentTab(keys: readonly TabKey[], open: TabKey | null): TabKey {
  return open !== null && keys.includes(open) ? open : keys[0];
}

/** The tab the address asks for (?account=2); the first for none or one that isn't there. */
export function tabFromSearch(search: string, keys: readonly TabKey[]): TabKey {
  const asked = new URLSearchParams(search).get("account") ?? "";
  return currentTab(keys, /^\d+$/.test(asked) ? Number(asked) : null);
}

/** Where a key leads from a tab: arrows around both ends, Home and End; null for any other key. */
export function tabAfterKey(keys: readonly TabKey[], from: TabKey, key: string): TabKey | null {
  const at = keys.indexOf(from);
  if (key === "ArrowRight") return keys[(at + 1) % keys.length];
  if (key === "ArrowLeft") return keys[(at - 1 + keys.length) % keys.length];
  if (key === "Home") return keys[0];
  if (key === "End") return keys[keys.length - 1];
  return null;
}

/** The account to open after removing one: the one before it, or the first left. */
export function tabAfterRemoval(accounts: readonly HasId[], removed: number): number {
  const at = accounts.findIndex((a) => a.id === removed);
  return accounts[at > 0 ? at - 1 : 1].id;
}

/** "Remove Roth IRA and its 12 holdings?" */
export function removalQuestion(name: string, holdings: number): string {
  if (holdings === 0) return `Remove ${name}?`;
  return `Remove ${name} and its ${holdings} ${holdings === 1 ? "holding" : "holdings"}?`;
}
