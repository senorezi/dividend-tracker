import { describe, expect, it, vi } from "vitest";
import { holdingsResponse } from "@/app/api/_lib/holdings";
import { InvalidInputError } from "@/core/application/errors";
import type { Holding, Portfolio } from "@/core/domain/dividends";

const SITE = "https://dividends.carlcastillo.dev";
const portfolio = { sample: false, accounts: [] } as unknown as Portfolio;

function deps(signedIn = true) {
  return {
    auth: { owner: (token: string | null) => (signedIn && token === "good" ? "owner@example.com" : null) },
    siteUrl: SITE,
    save: vi.fn<(owner: string, accountId: number, h: Holding) => Promise<Portfolio>>(async () => portfolio),
    remove: vi.fn<(owner: string, accountId: number, ticker: string) => Promise<Portfolio>>(async () => portfolio),
  };
}

function request(method: string, opts: { body?: unknown; query?: string; origin?: string | null; cookie?: string | null } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const origin = opts.origin === undefined ? SITE : opts.origin;
  if (origin !== null) headers.origin = origin;
  const cookie = opts.cookie === undefined ? "dc_session=good" : opts.cookie;
  if (cookie !== null) headers.cookie = cookie;
  return new Request(`http://127.0.0.1:3000/api/holdings${opts.query ?? ""}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
  });
}

const body = { accountId: 2, ticker: "ko", shares: "120", avgCost: "58.40" };

describe("holdingsResponse", () => {
  it("saves a holding (PUT) and answers with the new portfolio, uncached", async () => {
    const d = deps();
    const res = await holdingsResponse(request("PUT", { body }), d);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(d.save).toHaveBeenCalledWith("owner@example.com", 2, { ticker: "KO", shares: 120, avgCost: 58.4 });
    expect(await res.json()).toEqual(portfolio);
  });

  it("removes a holding (DELETE ?account=&ticker=)", async () => {
    const d = deps();
    const res = await holdingsResponse(request("DELETE", { query: "?account=2&ticker=brk.b" }), d);
    expect(res.status).toBe(200);
    expect(d.remove).toHaveBeenCalledWith("owner@example.com", 2, "BRK.B");
  });

  it("refuses without a valid session (401), saving nothing", async () => {
    for (const cookie of [null, "dc_session=forged"]) {
      const d = deps();
      const res = await holdingsResponse(request("PUT", { body, cookie }), d);
      expect(res.status).toBe(401);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.save).not.toHaveBeenCalled();
    }
    const d = deps(false);
    expect((await holdingsResponse(request("DELETE", { query: "?account=2&ticker=KO" }), d)).status).toBe(401);
    expect(d.remove).not.toHaveBeenCalled();
    expect((await holdingsResponse(request("PUT", { body }), { ...deps(), auth: null })).status).toBe(401);
  });

  it("refuses a request from another site or without an Origin (403), saving nothing", async () => {
    for (const origin of [null, "https://evil.example", "http://dividends.carlcastillo.dev", `${SITE}.evil.example`]) {
      const d = deps();
      const res = await holdingsResponse(request("PUT", { body, origin }), d);
      expect(res.status, String(origin)).toBe(403);
      expect(d.save).not.toHaveBeenCalled();
    }
  });

  it("answers 400 to bad input, and to a body that isn't JSON", async () => {
    for (const bad of [{ ...body, shares: "0" }, { ...body, ticker: "$KO" }, { ...body, accountId: undefined }, { ...body, accountId: 0 }, {}, "not json"]) {
      const d = deps();
      const res = await holdingsResponse(request("PUT", { body: bad }), d);
      expect(res.status).toBe(400);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(d.save).not.toHaveBeenCalled();
    }
    const d = deps();
    for (const query of ["?account=2&ticker=", "?ticker=KO", "?account=x&ticker=KO", "?account=-1&ticker=KO"]) {
      expect((await holdingsResponse(request("DELETE", { query }), d)).status, query).toBe(400);
    }
    expect(d.remove).not.toHaveBeenCalled();
  });

  it("answers 400 with the use case's message when the list is full", async () => {
    const d = deps();
    d.save.mockImplementation(async () => {
      throw new InvalidInputError("You can keep up to 50 holdings.");
    });
    const res = await holdingsResponse(request("PUT", { body }), d);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "You can keep up to 50 holdings." });
  });

  it("answers 405 to any other method", async () => {
    expect((await holdingsResponse(request("POST", { body }), deps())).status).toBe(405);
  });
});
