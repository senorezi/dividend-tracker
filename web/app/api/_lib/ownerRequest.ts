// The checks every change goes through, whichever route it comes to.
import type { Auth } from "@/core/application/auth";
import { readCookie, SESSION_COOKIE } from "./cookies";
import { PRIVATE_CACHE_CONTROL } from "./respond";

export type OwnerDeps = {
  auth: Pick<Auth, "owner"> | null;
  /** SITE_URL: the only Origin allowed to change anything. */
  siteUrl: string;
};

export const refuse = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": PRIVATE_CACHE_CONTROL } });

/**
 * Who's asking for a change, or the refusal to send back. It needs a valid session (401)
 * and an Origin header equal to SITE_URL (403): with the cookie's SameSite=Lax, that
 * keeps another site from changing your accounts and holdings.
 */
export function ownerOf(request: Request, deps: OwnerDeps, what: string): { owner: string } | { refusal: Response } {
  const owner = deps.auth?.owner(readCookie(request.headers.get("cookie"), SESSION_COOKIE)) ?? null;
  if (!owner) return { refusal: refuse(401, `Sign in to change ${what}.`) };
  if (request.headers.get("origin") !== deps.siteUrl) return { refusal: refuse(403, "Not allowed from this page.") };
  return { owner };
}

/** The request's JSON, or null when it isn't JSON (which every body's check refuses with a 400). */
export async function jsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
