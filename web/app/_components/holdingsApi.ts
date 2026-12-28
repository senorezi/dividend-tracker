// The browser's calls to change an account's holdings.
import type { Holding } from "@/core/domain/dividends";
import { HOLDINGS_API } from "@/lib/routes";
import { send } from "./ownerApi";

/** Adds a holding to an account, or changes one it has. */
export const putHolding = (accountId: number, holding: Holding) => send(HOLDINGS_API, "PUT", { accountId, ...holding });

export const deleteHolding = (accountId: number, ticker: string) =>
  send(`${HOLDINGS_API}?${new URLSearchParams({ account: String(accountId), ticker })}`, "DELETE");
