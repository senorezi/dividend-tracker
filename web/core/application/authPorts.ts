// What sign-in needs from outside the application: Google, and a way to sign cookies.

/** Where to send the browser, and the values to check when it comes back. */
export type SignInRequest = { url: string; state: string; nonce: string; verifier: string };

/** The Google account that signed in, as its ID token says. */
export type GoogleAccount = { email: string; emailVerified: boolean };

export interface IdentityProvider {
  /** A new sign-in: Google's address with a fresh state, nonce and PKCE challenge. */
  signInRequest(): SignInRequest;
  /** Exchanges the code for the account. Throws if Google refuses or the ID token doesn't check out. */
  identify(code: string, verifier: string, nonce: string): Promise<GoogleAccount>;
}

export interface Signer {
  /** A tamper-proof token carrying the payload (readable, not secret). */
  sign(payload: Record<string, unknown>): string;
  /** The payload if the token was signed with this secret and is a JSON object, else null. */
  verify(token: string): Record<string, unknown> | null;
}
