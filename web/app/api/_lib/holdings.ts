import type { Holding, Portfolio } from "@/core/domain/dividends";
import { HoldingBody, HoldingQuery } from "@/lib/holdingInput";
import { jsonBody, type OwnerDeps, ownerOf, refuse } from "./ownerRequest";
import { paramsOf } from "./params";
import { respondPrivate } from "./respond";

export type HoldingsDeps = OwnerDeps & {
  save: (owner: string, accountId: number, holding: Holding) => Promise<Portfolio>;
  remove: (owner: string, accountId: number, ticker: string) => Promise<Portfolio>;
};

/**
 * PUT /api/holdings (a JSON body: accountId, ticker, shares, avgCost) adds or changes a
 * holding in an account; DELETE ?account=2&ticker=KO removes one. Both answer with your
 * portfolio, after ownerOf's checks. Bad input is a 400. Always "private, no-store".
 */
export async function holdingsResponse(request: Request, deps: HoldingsDeps): Promise<Response> {
  const who = ownerOf(request, deps, "holdings");
  if ("refusal" in who) return who.refusal;

  if (request.method === "PUT") {
    const body = await jsonBody(request);
    return respondPrivate(() => {
      const { accountId, ...holding } = HoldingBody.parse(body);
      return deps.save(who.owner, accountId, holding);
    });
  }
  if (request.method === "DELETE") {
    return respondPrivate(() => {
      const { account, ticker } = HoldingQuery.parse(paramsOf(new URL(request.url).searchParams));
      return deps.remove(who.owner, account, ticker);
    });
  }
  return refuse(405, "Use PUT or DELETE.");
}
