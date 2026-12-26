import { describe, expect, it } from "vitest";
import { clearCookie, readCookie, setCookie } from "@/app/api/_lib/cookies";

describe("readCookie", () => {
  it("finds a cookie among others", () => {
    expect(readCookie("a=1; dc_session=abc.def; b=2", "dc_session")).toBe("abc.def");
    expect(readCookie("dc_session=abc.def", "dc_session")).toBe("abc.def");
  });

  it("is null when the header or the cookie is missing or empty", () => {
    expect(readCookie(null, "dc_session")).toBeNull();
    expect(readCookie("", "dc_session")).toBeNull();
    expect(readCookie("other=1", "dc_session")).toBeNull();
    expect(readCookie("dc_session=", "dc_session")).toBeNull();
    // A name that only ends with the one asked for isn't it.
    expect(readCookie("xdc_session=1", "dc_session")).toBeNull();
  });

  it("keeps a value that contains '='", () => {
    expect(readCookie("dc_session=a=b", "dc_session")).toBe("a=b");
  });
});

describe("setCookie", () => {
  it("is HttpOnly, SameSite=Lax and Secure on https", () => {
    expect(setCookie("dc_session", "v", { path: "/", maxAge: 2_592_000, secure: true })).toBe(
      "dc_session=v; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure",
    );
  });

  it("leaves out Secure on http://localhost, where the browser wouldn't send it back", () => {
    expect(setCookie("dc_oauth", "v", { path: "/api/auth/google", maxAge: 600, secure: false })).toBe(
      "dc_oauth=v; Path=/api/auth/google; Max-Age=600; HttpOnly; SameSite=Lax",
    );
  });
});

describe("clearCookie", () => {
  it("expires the cookie at the same path", () => {
    expect(clearCookie("dc_session", "/", true)).toBe("dc_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure");
  });
});
