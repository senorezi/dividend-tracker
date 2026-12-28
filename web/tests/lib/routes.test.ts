import { describe, expect, it } from "vitest";
import {
  accountPath,
  ACCOUNTS_API,
  GOOGLE_CALLBACK,
  HOLDINGS_API,
  HOME,
  PORTFOLIO_API,
  PORTFOLIO_URL,
  REFRESH_API,
  SIGN_IN_PAGE,
  SIGN_IN_WITH_GOOGLE,
  SIGN_OUT,
} from "@/lib/routes";

describe("pages", () => {
  it("puts the tracker at the root and the sign-in page beside it", () => {
    expect(HOME).toBe("/");
    expect(SIGN_IN_PAGE).toBe("/sign-in");
  });

  it("keeps the open account in the address, by its number only", () => {
    expect(accountPath("all")).toBe("/");
    expect(accountPath(2)).toBe("/?account=2");
  });

  it("links back to the portfolio over https", () => {
    expect(PORTFOLIO_URL).toBe("https://carlcastillo.dev");
  });
});

describe("API routes", () => {
  it("are under /api/, where Caddy keeps the refresh endpoint closed from outside", () => {
    expect(PORTFOLIO_API).toBe("/api/portfolio");
    expect(ACCOUNTS_API).toBe("/api/accounts");
    expect(HOLDINGS_API).toBe("/api/holdings");
    expect(REFRESH_API).toBe("/api/refresh");
  });

  it("put the Google callback under the sign-in route (its cookie's path covers both)", () => {
    expect(SIGN_IN_WITH_GOOGLE).toBe("/api/auth/google");
    expect(GOOGLE_CALLBACK).toBe("/api/auth/google/callback");
    expect(GOOGLE_CALLBACK.startsWith(`${SIGN_IN_WITH_GOOGLE}/`)).toBe(true);
    expect(SIGN_OUT).toBe("/api/auth/sign-out");
  });
});
