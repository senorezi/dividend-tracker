import { describe, expect, it, vi } from "vitest";
import { callbackResponse, signInResponse, signOutResponse } from "@/app/api/_lib/auth";
import type { Auth, FinishResult } from "@/core/application/auth";

const SITE = "https://dividends.carlcastillo.dev";

function fakeAuth(result: FinishResult = { ok: true, session: "session-token", maxAge: 2_592_000 }) {
  return {
    startSignIn: vi.fn(() => ({ redirectTo: "https://accounts.google.com/o/oauth2/v2/auth?x=1", pending: "pending-token", maxAge: 600 })),
    finishSignIn: vi.fn(async () => result),
    owner: vi.fn(() => null),
  } satisfies Auth;
}

const cookies = (res: Response) => res.headers.getSetCookie();

describe("signInResponse", () => {
  it("sets the pending cookie for the callback's path and sends you to Google, uncached", () => {
    const res = signInResponse(fakeAuth(), SITE);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://accounts.google.com/o/oauth2/v2/auth?x=1");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cookies(res)).toEqual(["dc_oauth=pending-token; Path=/api/auth/google; Max-Age=600; HttpOnly; SameSite=Lax; Secure"]);
  });

  it("sends you back to the sign-in page when sign-in isn't configured", () => {
    const res = signInResponse(null, SITE);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(`${SITE}/sign-in?error=unavailable`);
    expect(cookies(res)).toEqual([]);
  });

  it("leaves out Secure for http://localhost", () => {
    expect(cookies(signInResponse(fakeAuth(), "http://localhost:3000"))[0]).not.toContain("Secure");
  });
});

describe("callbackResponse", () => {
  const callback = (query: string, cookie: string | null = "dc_oauth=pending-token") =>
    new Request(`http://127.0.0.1:3000/api/auth/google/callback${query}`, {
      headers: cookie ? { cookie } : {},
    });

  it("passes Google's answer and the pending cookie to the sign-in", async () => {
    const auth = fakeAuth();
    await callbackResponse(callback("?code=c1&state=s1"), auth, SITE);
    expect(auth.finishSignIn).toHaveBeenCalledWith({ code: "c1", state: "s1", error: null }, "pending-token");
  });

  it("on success sets the 30-day session, clears the pending cookie and opens the tracker", async () => {
    const res = await callbackResponse(callback("?code=c1&state=s1"), fakeAuth(), SITE);
    expect(res.status).toBe(302);
    // SITE_URL, not the address the app was reached at behind Caddy.
    expect(res.headers.get("Location")).toBe(`${SITE}/`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cookies(res)).toEqual([
      "dc_session=session-token; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure",
      "dc_oauth=; Path=/api/auth/google; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    ]);
  });

  it("on failure sets no session and goes to the sign-in page with the reason", async () => {
    for (const reason of ["not-allowed", "failed"] as const) {
      const auth = fakeAuth({ ok: false, reason });
      const res = await callbackResponse(callback("?code=c1&state=wrong"), auth, SITE);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe(`${SITE}/sign-in?error=${reason}`);
      expect(cookies(res)).toEqual(["dc_oauth=; Path=/api/auth/google; Max-Age=0; HttpOnly; SameSite=Lax; Secure"]);
    }
  });

  it("passes a missing cookie and Google's error through as nulls and the error", async () => {
    const auth = fakeAuth({ ok: false, reason: "failed" });
    await callbackResponse(callback("?error=access_denied&state=s1", null), auth, SITE);
    expect(auth.finishSignIn).toHaveBeenCalledWith({ code: null, state: "s1", error: "access_denied" }, null);
  });

  it("goes to the sign-in page when sign-in isn't configured", async () => {
    const res = await callbackResponse(callback("?code=c1&state=s1"), null, SITE);
    expect(res.headers.get("Location")).toBe(`${SITE}/sign-in?error=unavailable`);
  });
});

describe("signOutResponse", () => {
  it("clears the session and goes back to the tracker (303, so the browser follows with GET)", () => {
    const res = signOutResponse(SITE);
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`${SITE}/`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cookies(res)).toEqual(["dc_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure"]);
  });
});
