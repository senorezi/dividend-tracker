import type { Auth } from "@/core/application/auth";
import type { Holding, Portfolio } from "@/core/domain/dividends";
import { HoldingInput, TickerQuery } from "@/lib/holdingInput";
import { readCookie, SESSION_COOKIE } from "./cookies";
import { paramsOf } from "./params";
import { PRIVATE_CACHE_CONTROL, respondPrivate } from "./respond";

export type HoldingsDeps = {
  auth: Pick<Auth, "owner"> | null;
  /** SITE_URL: the only Origin allowed to change holdings. */
  siteUrl: string;
  save: (owner: string, holding: Holding) => Portfolio;
  remove: (owner: string, ticker: string) => Portfolio;
};

const refuse = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": PRIVATE_CACHE_CONTROL } });

/**
 * PUT /api/holdings (a JSON body: ticker, shares, avgCost) adds or
 * changes a holding; DELETE ?ticker=KO removes one. Both answer with your portfolio.
 * They need a valid session (401) and an Origin header equal to SITE_URL (403): with the
 * cookie's SameSite=Lax, that keeps another site from changing your holdings. Bad input
 * is a 400. Always "private, no-store".
 */
export async function holdingsResponse(request: Request, deps: HoldingsDeps): Promise<Response> {
  const owner = deps.auth?.owner(readCookie(request.headers.get("cookie"), SESSION_COOKIE)) ?? null;
  if (!owner) return refuse(401, "Sign in to change holdings.");
  if (request.headers.get("origin") !== deps.siteUrl) return refuse(403, "Not allowed from this page.");

  if (request.method === "PUT") {
    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      // Not JSON: HoldingInput refuses null with a 400.
    }
    return respondPrivate(() => deps.save(owner, HoldingInput.parse(body)));
  }
  if (request.method === "DELETE") {
    const query = paramsOf(new URL(request.url).searchParams);
    return respondPrivate(() => deps.remove(owner, TickerQuery.parse(query).ticker));
  }
  return refuse(405, "Use PUT or DELETE.");
}
