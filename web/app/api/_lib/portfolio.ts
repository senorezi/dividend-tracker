import type { Auth } from "@/core/application/auth";
import type { Portfolio } from "@/core/domain/dividends";
import { readCookie, SESSION_COOKIE } from "./cookies";
import { respondPrivate } from "./respond";

/**
 * GET /api/portfolio: the owner's holdings for a valid session, the
 * sample for anyone else (no cookie, a bad or expired one, or sign-in not configured).
 * Always "private, no-store".
 */
export async function portfolioResponse(
  cookieHeader: string | null,
  auth: Pick<Auth, "owner"> | null,
  getPortfolio: (owner: string | null) => Promise<Portfolio>,
): Promise<Response> {
  const owner = auth?.owner(readCookie(cookieHeader, SESSION_COOKIE)) ?? null;
  return respondPrivate(() => getPortfolio(owner));
}
