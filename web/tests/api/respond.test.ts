import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { PRIVATE_CACHE_CONTROL, respondPrivate } from "@/app/api/_lib/respond";
import { InvalidInputError } from "@/core/application/errors";

afterEach(() => vi.restoreAllMocks());

// Responses can hold someone's holdings, and Cloudflare sits in front of the site:
// they must never be stored, not even the sample or an error.
describe("respondPrivate", () => {
  it("returns the result with private, no-store", async () => {
    const res = await respondPrivate(() => ({ ok: true }));
    expect(res.status).toBe(200);
    expect(PRIVATE_CACHE_CONTROL).toBe("private, no-store");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("turns bad input into a 400 with the message, still private", async () => {
    const res = await respondPrivate(() => z.object({ ticker: z.string("ticker is required") }).parse({}));
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ error: "ticker is required" });
  });

  it("turns a use case's InvalidInputError into a 400 with its message", async () => {
    const res = await respondPrivate(() => {
      throw new InvalidInputError("You can keep up to 50 holdings.");
    });
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe(PRIVATE_CACHE_CONTROL);
    expect(await res.json()).toEqual({ error: "You can keep up to 50 holdings." });
  });

  it("waits for the work, and treats a later failure the same way", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await (await respondPrivate(async () => ({ ok: true }))).json()).toEqual({ ok: true });
    const refused = await respondPrivate(() => Promise.reject(new InvalidInputError("Keep at least one account.")));
    const broken = await respondPrivate(() => Promise.reject(new Error("connection lost to the database")));
    expect([refused.status, broken.status]).toEqual([400, 500]);
    expect(await refused.json()).toEqual({ error: "Keep at least one account." });
    expect(JSON.stringify(await broken.json())).not.toContain("connection");
    for (const res of [refused, broken]) expect(res.headers.get("Cache-Control")).toBe(PRIVATE_CACHE_CONTROL);
  });

  it("hides other errors behind a generic, private 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await respondPrivate(() => {
      throw new Error("SQLITE_CANTOPEN: C:\\secret\\path\\dividends.db");
    });
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(JSON.stringify(await res.json())).not.toContain("secret");
    expect(log).toHaveBeenCalledOnce();
  });
});
