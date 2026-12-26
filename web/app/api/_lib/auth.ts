// The sign-in routes' responses. Every one is "private, no-store": they set cookies, and
// Cloudflare caches /api/. Redirects use SITE_URL, not the request's address, which behind
// Caddy is the app's local one.
import type { Auth } from "@/core/application/auth";
import { HOME, SIGN_IN_PAGE, SIGN_IN_WITH_GOOGLE } from "@/lib/routes";
import { clearCookie, PENDING_COOKIE, readCookie, SESSION_COOKIE, setCookie } from "./cookies";
import { PRIVATE_CACHE_CONTROL } from "./respond";

const secure = (siteUrl: string) => siteUrl.startsWith("https://");

function redirect(location: string, cookies: string[] = [], status = 302): Response {
  const headers = new Headers({ Location: location, "Cache-Control": PRIVATE_CACHE_CONTROL });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
}

const signInPage = (siteUrl: string, error: string) => `${siteUrl}${SIGN_IN_PAGE}?error=${error}`;

/** GET /api/auth/google: remember the sign-in in a 10-minute cookie, then go to Google. */
export function signInResponse(auth: Auth | null, siteUrl: string): Response {
  if (!auth) return redirect(signInPage(siteUrl, "unavailable"));
  const { redirectTo, pending, maxAge } = auth.startSignIn();
  return redirect(redirectTo, [setCookie(PENDING_COOKIE, pending, { path: SIGN_IN_WITH_GOOGLE, maxAge, secure: secure(siteUrl) })]);
}

/** GET /api/auth/google/callback: Google's answer. Signed in → the tracker; otherwise the sign-in page. */
export async function callbackResponse(request: Request, auth: Auth | null, siteUrl: string): Promise<Response> {
  if (!auth) return redirect(signInPage(siteUrl, "unavailable"));
  const query = new URL(request.url).searchParams;
  const result = await auth.finishSignIn(
    { code: query.get("code"), state: query.get("state"), error: query.get("error") },
    readCookie(request.headers.get("cookie"), PENDING_COOKIE),
  );
  const clearPending = clearCookie(PENDING_COOKIE, SIGN_IN_WITH_GOOGLE, secure(siteUrl));
  if (!result.ok) return redirect(signInPage(siteUrl, result.reason), [clearPending]);
  const session = setCookie(SESSION_COOKIE, result.session, { path: "/", maxAge: result.maxAge, secure: secure(siteUrl) });
  return redirect(`${siteUrl}${HOME}`, [session, clearPending]);
}

/** POST /api/auth/sign-out: clear the session, back to the tracker (303: the browser follows with GET). */
export function signOutResponse(siteUrl: string): Response {
  return redirect(`${siteUrl}${HOME}`, [clearCookie(SESSION_COOKIE, "/", secure(siteUrl))], 303);
}
