# 0003. One owner, a hand-written Google sign-in, a signed cookie

Status: accepted, 2026-12-21

## Context

Only the owner's holdings are real; visitors should still see a working tool. The site's framework version had no stable auth library at the time.

## Decision

Sign-in with Google written here: OAuth with PKCE, `state` and `nonce` in a signed short-lived cookie, the ID token's issuer, audience, expiry and nonce checked, and the email compared with one allowed address. The session is an HMAC-signed cookie (30 days, `HttpOnly`, `SameSite=Lax`, `Secure` over https), with no session table. Changing holdings also needs an `Origin` equal to the site's address. Visitors see a sample portfolio with real prices and made-up shares.

Turned down: Auth.js (a beta for this Next.js version, with its own conventions, for one user and one provider) and Cloudflare Access (no sign-in page of its own and no sample for visitors).

## Consequences

- About 150 lines of sign-in code, all tested with fakes.
- Changing the session secret or the allowed email signs the owner out everywhere.
- Opening sign-in to everyone would need accounts and a session table; the Job Tracker does that, in Postgres.
