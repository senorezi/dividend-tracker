// The browser's calls to change the accounts themselves.
import { ACCOUNTS_API } from "@/lib/routes";
import { send } from "./ownerApi";

/** The new account comes last in the answer. */
export const postAccount = (name: string) => send(ACCOUNTS_API, "POST", { name });

export const putAccount = (id: number, name: string) => send(ACCOUNTS_API, "PUT", { id, name });

/** Removes the account and its holdings. */
export const deleteAccount = (id: number) => send(`${ACCOUNTS_API}?id=${id}`, "DELETE");
