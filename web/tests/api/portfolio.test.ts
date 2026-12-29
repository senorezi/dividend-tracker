import { describe, expect, it, vi } from "vitest";
import { portfolioResponse } from "@/app/api/_lib/portfolio";
import type { Portfolio } from "@/core/domain/dividends";

const portfolioFor = async (owner: string | null) => ({ sample: owner === null, owner }) as unknown as Portfolio;
const auth = { owner: (token: string | null) => (token === "good" ? "owner@example.com" : null) };

describe("portfolioResponse", () => {
  it("gives the sample without a session cookie, uncached", async () => {
    const get = vi.fn(portfolioFor);
    const res = await portfolioResponse(null, auth, get);
    expect(get).toHaveBeenCalledWith(null);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ sample: true });
  });

  it("gives the sample for a bad session cookie", async () => {
    const get = vi.fn(portfolioFor);
    await portfolioResponse("dc_session=forged", auth, get);
    expect(get).toHaveBeenCalledWith(null);
  });

  it("gives the owner's holdings for a valid session, uncached", async () => {
    const get = vi.fn(portfolioFor);
    const res = await portfolioResponse("a=1; dc_session=good", auth, get);
    expect(get).toHaveBeenCalledWith("owner@example.com");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ sample: false });
  });

  it("gives the sample when sign-in isn't configured", async () => {
    const get = vi.fn(portfolioFor);
    await portfolioResponse("dc_session=good", null, get);
    expect(get).toHaveBeenCalledWith(null);
  });
});
