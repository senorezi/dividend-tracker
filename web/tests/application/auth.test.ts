import { describe, expect, it, vi } from "vitest";
import { makeAuth, PENDING_MINUTES, SESSION_DAYS } from "@/core/application/auth";
import type { GoogleAccount, IdentityProvider, Signer } from "@/core/application/authPorts";

const NOW = new Date("2026-12-21T15:00:00Z");
const OWNER = "owner@example.com";

/** Signs by writing the payload as JSON with a marker; verify reads it back. Enough to test the use case. */
class FakeSigner implements Signer {
  sign(payload: Record<string, unknown>): string {
    return `signed:${JSON.stringify(payload)}`;
  }
  verify(token: string): Record<string, unknown> | null {
    return token.startsWith("signed:") ? JSON.parse(token.slice(7)) : null;
  }
}

class FakeIdentity implements IdentityProvider {
  account: GoogleAccount = { email: OWNER, emailVerified: true };
  fails = false;
  asked: { code: string; verifier: string; nonce: string }[] = [];
  signInRequest() {
    return { url: "https://accounts.example/auth?x=1", state: "st", nonce: "nn", verifier: "vv" };
  }
  async identify(code: string, verifier: string, nonce: string) {
    this.asked.push({ code, verifier, nonce });
    if (this.fails) throw new Error("Google answered 400");
    return this.account;
  }
}

function setup(allowedEmail = OWNER) {
  const identity = new FakeIdentity();
  const signer = new FakeSigner();
  const clock = { now: () => NOW };
  const auth = makeAuth({ identity, signer, clock, allowedEmail });
  return { auth, identity, signer, clock };
}

const params = (over: Partial<{ code: string | null; state: string | null; error: string | null }> = {}) => ({
  code: "the-code",
  state: "st",
  error: null,
  ...over,
});

describe("startSignIn", () => {
  it("sends you to Google and keeps state, nonce and verifier in a signed pending token for 10 minutes", () => {
    const { auth, signer } = setup();
    const start = auth.startSignIn();
    expect(start.redirectTo).toBe("https://accounts.example/auth?x=1");
    expect(start.maxAge).toBe(PENDING_MINUTES * 60);
    expect(signer.verify(start.pending)).toEqual({
      kind: "pending",
      state: "st",
      nonce: "nn",
      verifier: "vv",
      exp: NOW.getTime() + PENDING_MINUTES * 60_000,
    });
  });
});

describe("finishSignIn", () => {
  it("signs in the owner, with a session that lasts 30 days", async () => {
    const { auth, identity, signer } = setup();
    const result = await auth.finishSignIn(params(), auth.startSignIn().pending);
    expect(identity.asked).toEqual([{ code: "the-code", verifier: "vv", nonce: "nn" }]);
    expect(result).toMatchObject({ ok: true, maxAge: SESSION_DAYS * 24 * 3600 });
    if (!result.ok) throw new Error("expected ok");
    expect(signer.verify(result.session)).toEqual({
      kind: "session",
      email: OWNER,
      exp: NOW.getTime() + SESSION_DAYS * 24 * 3_600_000,
    });
  });

  it("ignores case and spaces when comparing the email", async () => {
    const { auth, identity } = setup("  Owner@Example.com ");
    identity.account = { email: "OWNER@example.COM", emailVerified: true };
    expect((await auth.finishSignIn(params(), auth.startSignIn().pending)).ok).toBe(true);
  });

  it("refuses another account, or the owner's address unverified, as not allowed", async () => {
    for (const account of [
      { email: "someone@example.com", emailVerified: true },
      { email: OWNER, emailVerified: false },
      { email: "", emailVerified: true },
    ]) {
      const { auth, identity } = setup();
      identity.account = account;
      expect(await auth.finishSignIn(params(), auth.startSignIn().pending)).toEqual({ ok: false, reason: "not-allowed" });
    }
  });

  it("lets nobody in when no owner email is configured", async () => {
    const { auth } = setup("");
    expect(await auth.finishSignIn(params(), auth.startSignIn().pending)).toEqual({ ok: false, reason: "not-allowed" });
  });

  it("fails without asking Google when the pending token or state doesn't match", async () => {
    const { auth, identity, signer } = setup();
    const pending = auth.startSignIn().pending;
    const expired = signer.sign({ kind: "pending", state: "st", nonce: "nn", verifier: "vv", exp: NOW.getTime() });
    const session = signer.sign({ kind: "session", state: "st", nonce: "nn", verifier: "vv", exp: NOW.getTime() + 1 });
    const cases: [ReturnType<typeof params>, string | null][] = [
      [params({ state: "other" }), pending],
      [params({ state: null }), pending],
      [params({ code: null }), pending],
      [params({ code: "" }), pending],
      [params({ error: "access_denied" }), pending],
      [params(), null],
      [params(), "forged"],
      [params(), expired],
      [params(), session],
    ];
    for (const [p, token] of cases) {
      expect(await auth.finishSignIn(p, token)).toEqual({ ok: false, reason: "failed" });
    }
    expect(identity.asked).toEqual([]);
  });

  it("fails when Google refuses the code or the ID token doesn't check out", async () => {
    const { auth, identity } = setup();
    identity.fails = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await auth.finishSignIn(params(), auth.startSignIn().pending)).toEqual({ ok: false, reason: "failed" });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});

describe("owner", () => {
  it("is the owner's email for a valid session", async () => {
    const { auth } = setup();
    const result = await auth.finishSignIn(params(), auth.startSignIn().pending);
    if (!result.ok) throw new Error("expected ok");
    expect(auth.owner(result.session)).toBe(OWNER);
  });

  it("is null without a session, for a forged, expired or pending token, or another email", () => {
    const { auth, signer } = setup();
    const later = NOW.getTime() + 1000;
    for (const token of [
      null,
      "",
      "forged",
      signer.sign({ kind: "session", email: OWNER, exp: NOW.getTime() }),
      signer.sign({ kind: "pending", email: OWNER, exp: later }),
      signer.sign({ kind: "session", email: "someone@example.com", exp: later }),
      signer.sign({ kind: "session", email: 42, exp: later }),
      signer.sign({ kind: "session", email: OWNER, exp: "soon" }),
    ]) {
      expect(auth.owner(token)).toBeNull();
    }
  });

  it("ends a session when the owner email changes", () => {
    const { signer } = setup();
    const token = signer.sign({ kind: "session", email: OWNER, exp: NOW.getTime() + 1000 });
    expect(setup("new@example.com").auth.owner(token)).toBeNull();
  });
});
