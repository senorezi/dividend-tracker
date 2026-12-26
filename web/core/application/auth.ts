// Sign-in for the site's one user, the owner. Google says who you are;
// only AUTH_ALLOWED_EMAIL, verified by Google, gets a session. There's no session table:
// the session is a signed token in a cookie, checked on every request.
import type { IdentityProvider, Signer } from "./authPorts";

export const SESSION_DAYS = 30;
export const PENDING_MINUTES = 10;

const DAY_MS = 24 * 3_600_000;

/** What Google sent back to the callback. */
export type CallbackParams = { code: string | null; state: string | null; error: string | null };

export type SignInFailure = "not-allowed" | "failed";

/** A signed session token and how long its cookie lasts (seconds), or why sign-in failed. */
export type FinishResult = { ok: true; session: string; maxAge: number } | { ok: false; reason: SignInFailure };

export type AuthDeps = {
  identity: IdentityProvider;
  signer: Signer;
  clock: { now(): Date };
  /** The one Google address that may sign in. Empty: nobody can. */
  allowedEmail: string;
};

const normalize = (email: string) => email.trim().toLowerCase();

export function makeAuth({ identity, signer, clock, allowedEmail }: AuthDeps) {
  const allowed = normalize(allowedEmail);
  const isAllowed = (email: string) => allowed !== "" && normalize(email) === allowed;

  /** A token's payload if it's ours, of this kind, and not expired. */
  function read(token: string | null, kind: "pending" | "session"): Record<string, unknown> | null {
    if (!token) return null;
    const payload = signer.verify(token);
    if (!payload || payload.kind !== kind) return null;
    if (typeof payload.exp !== "number" || payload.exp <= clock.now().getTime()) return null;
    return payload;
  }

  return {
    /** Where to send the browser, and a signed token (for a short-lived cookie) to check its return. */
    startSignIn(): { redirectTo: string; pending: string; maxAge: number } {
      const { url, state, nonce, verifier } = identity.signInRequest();
      const exp = clock.now().getTime() + PENDING_MINUTES * 60_000;
      return {
        redirectTo: url,
        pending: signer.sign({ kind: "pending", state, nonce, verifier, exp }),
        maxAge: PENDING_MINUTES * 60,
      };
    },

    /**
     * Google's answer, checked against the pending token: the same state (so the answer
     * belongs to a sign-in this browser started), then the code exchanged, then the account
     * compared with the owner's. Google isn't asked when the state doesn't match.
     */
    async finishSignIn(params: CallbackParams, pendingToken: string | null): Promise<FinishResult> {
      const pending = read(pendingToken, "pending");
      if (!pending || params.error || !params.code || !params.state || params.state !== pending.state) {
        return { ok: false, reason: "failed" };
      }
      let account;
      try {
        account = await identity.identify(params.code, String(pending.verifier), String(pending.nonce));
      } catch (err) {
        console.error("Sign-in failed:", err instanceof Error ? err.message : err);
        return { ok: false, reason: "failed" };
      }
      if (!account.emailVerified || !isAllowed(account.email)) return { ok: false, reason: "not-allowed" };
      const exp = clock.now().getTime() + SESSION_DAYS * DAY_MS;
      return {
        ok: true,
        session: signer.sign({ kind: "session", email: normalize(account.email), exp }),
        maxAge: SESSION_DAYS * 24 * 3600,
      };
    },

    /** Who a session token belongs to: the owner's email, or null (none, forged, expired, someone else). */
    owner(sessionToken: string | null): string | null {
      const payload = read(sessionToken, "session");
      if (!payload || typeof payload.email !== "string" || !isAllowed(payload.email)) return null;
      return payload.email;
    },
  };
}

export type Auth = ReturnType<typeof makeAuth>;
