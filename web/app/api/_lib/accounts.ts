import type { Portfolio } from "@/core/domain/dividends";
import { AccountBody, AccountQuery, NewAccountBody } from "@/lib/accountInput";
import { jsonBody, type OwnerDeps, ownerOf, refuse } from "./ownerRequest";
import { paramsOf } from "./params";
import { respondPrivate } from "./respond";

export type AccountsDeps = OwnerDeps & {
  add: (owner: string, name: string) => Promise<Portfolio>;
  rename: (owner: string, id: number, name: string) => Promise<Portfolio>;
  remove: (owner: string, id: number) => Promise<Portfolio>;
};

/**
 * POST /api/accounts (a JSON body: name) adds an account; PUT (id, name) renames one;
 * DELETE ?id=2 removes one and its holdings. All answer with your portfolio, after
 * ownerOf's checks. Bad input is a 400. Always "private, no-store".
 */
export async function accountsResponse(request: Request, deps: AccountsDeps): Promise<Response> {
  const who = ownerOf(request, deps, "accounts");
  if ("refusal" in who) return who.refusal;

  if (request.method === "POST") {
    const body = await jsonBody(request);
    return respondPrivate(() => deps.add(who.owner, NewAccountBody.parse(body).name));
  }
  if (request.method === "PUT") {
    const body = await jsonBody(request);
    return respondPrivate(() => {
      const { id, name } = AccountBody.parse(body);
      return deps.rename(who.owner, id, name);
    });
  }
  if (request.method === "DELETE") {
    return respondPrivate(() => {
      const { id } = AccountQuery.parse(paramsOf(new URL(request.url).searchParams));
      return deps.remove(who.owner, id);
    });
  }
  return refuse(405, "Use POST, PUT or DELETE.");
}
