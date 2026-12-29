import path from "node:path";
import { describe, expect, it } from "vitest";
import { authReady, loadConfig } from "@/infrastructure/config";

const ready = {
  GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secret",
  AUTH_ALLOWED_EMAIL: "owner@example.com",
  SESSION_SECRET: "x".repeat(64),
};

describe("loadConfig", () => {
  it("defaults to the PC's files and http://localhost:3000", () => {
    const c = loadConfig({});
    expect(c.dividendsDb).toBe(path.join(process.cwd(), "..", "dividends.db"));
    expect(c.databaseUrl).toBe("");
    expect(c.siteUrl).toBe("http://localhost:3000");
    expect(c.googleClientId).toBe("");
    expect(c.sessionSecret).toBe("");
  });

  it("reads the Postgres address", () => {
    expect(loadConfig({ DIVIDENDS_DATABASE_URL: "postgresql:///dividends" }).databaseUrl).toBe("postgresql:///dividends");
  });

  it("reads the sign-in settings, and drops a trailing slash from SITE_URL", () => {
    const c = loadConfig({ ...ready, SITE_URL: "https://dividends.carlcastillo.dev/" });
    expect(c.siteUrl).toBe("https://dividends.carlcastillo.dev");
    expect(c.googleClientId).toBe(ready.GOOGLE_CLIENT_ID);
    expect(c.googleClientSecret).toBe("secret");
    expect(c.authAllowedEmail).toBe("owner@example.com");
    expect(c.sessionSecret).toBe(ready.SESSION_SECRET);
  });
});

describe("authReady", () => {
  it("is true only with all four sign-in settings and a secret of 32 characters or more", () => {
    expect(authReady(loadConfig(ready))).toBe(true);
    expect(authReady(loadConfig({ ...ready, SESSION_SECRET: "x".repeat(32) }))).toBe(true);
    for (const missing of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_ALLOWED_EMAIL", "SESSION_SECRET"]) {
      expect(authReady(loadConfig({ ...ready, [missing]: "" }))).toBe(false);
    }
    expect(authReady(loadConfig({ ...ready, SESSION_SECRET: "x".repeat(31) }))).toBe(false);
  });
});
