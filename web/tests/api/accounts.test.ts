import { describe, expect, it, vi } from "vitest";
import { accountsResponse } from "@/app/api/_lib/accounts";
import { InvalidInputError } from "@/core/application/errors";
import type { Portfolio } from "@/core/domain/dividends";

const SITE = "https://dividends.carlcastillo.dev";
const OWNER = "owner@example.com";
const portfolio = { sample: false, accounts: [] } as unknown as Portfolio;

function deps() {
  return {
    auth: { owner: (token: string | null) => (token === "good" ? OWNER : null) },
    siteUrl: SITE,
    add: vi.fn<(owner: string, name: string) => Promise<Portfolio>>(async () => portfolio),
    rename: vi.fn<(owner: string, id: number, name: string) => Promise<Portfolio>>(async () => portfolio),
    remove: vi.fn<(owner: string, id: number) => Promise<Portfolio>>(async () => portfolio),
  };
}

function request(method: string, opts: { body?: unknown; query?: string; origin?: string; cookie?: string } = {}) {
  return new Request(`http://127.0.0.1:3000/api/accounts${opts.query ?? ""}`, {
    method,
    headers: { "Content-Type": "application/json", origin: opts.origin ?? SITE, cookie: opts.cookie ?? "dc_session=good" },
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
  });
}

/** One good request of each kind. */
const GOOD = [
  request.bind(null, "POST", { body: { name: "Roth IRA" } }),
  request.bind(null, "PUT", { body: { id: 2, name: "Joint" } }),
  request.bind(null, "DELETE", { query: "?id=2" }),
];

describe("accountsResponse", () => {
  it("adds (POST), renames (PUT) and removes (DELETE ?id=), answering with the portfolio, uncached", async () => {
    const d = deps();
    for (const make of GOOD) {
      const res = await accountsResponse(make(), d);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await res.json()).toEqual(portfolio);
    }
    expect(d.add).toHaveBeenCalledExactlyOnceWith(OWNER, "Roth IRA");
    expect(d.rename).toHaveBeenCalledExactlyOnceWith(OWNER, 2, "Joint");
    expect(d.remove).toHaveBeenCalledExactlyOnceWith(OWNER, 2);
  });

  it("refuses without a session (401) and from another site (403), changing nothing", async () => {
    const d = deps();
    for (const [method, opts] of [
      ["POST", { body: { name: "Roth IRA" } }],
      ["PUT", { body: { id: 2, name: "Joint" } }],
      ["DELETE", { query: "?id=2" }],
    ] as const) {
      const signedOut = await accountsResponse(request(method, { ...opts, cookie: "dc_session=forged" }), d);
      const elsewhere = await accountsResponse(request(method, { ...opts, origin: "https://evil.example" }), d);
      expect([signedOut.status, elsewhere.status], method).toEqual([401, 403]);
      expect(signedOut.headers.get("Cache-Control")).toBe("private, no-store");
      expect(elsewhere.headers.get("Cache-Control")).toBe("private, no-store");
    }
    expect(d.add).not.toHaveBeenCalled();
    expect(d.rename).not.toHaveBeenCalled();
    expect(d.remove).not.toHaveBeenCalled();
  });

  it("answers 400 to bad input, a body that isn't JSON, and a use case's refusal", async () => {
    const d = deps();
    for (const bad of [
      request("POST", { body: { name: " " } }),
      request("POST", { body: "not json" }),
      request("PUT", { body: { name: "Joint" } }),
      request("DELETE"),
      request("DELETE", { query: "?id=x" }),
    ]) {
      expect((await accountsResponse(bad, d)).status).toBe(400);
    }
    d.add.mockImplementation(async () => {
      throw new InvalidInputError("You can keep up to 5 accounts.");
    });
    const res = await accountsResponse(GOOD[0](), d);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "You can keep up to 5 accounts." });
  });

  it("answers 405 to any other method", async () => {
    expect((await accountsResponse(request("PATCH", { body: {} }), deps())).status).toBe(405);
  });
});
