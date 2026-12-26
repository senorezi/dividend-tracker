import { describe, expect, it, vi } from "vitest";
import { refreshResponse } from "@/app/api/_lib/refresh";
import type { RefreshSummary } from "@/core/application/dividendUseCases";

const SECRET = "s3cret-for-tests";
const done: RefreshSummary = { status: "done", tickers: 7, asOf: "2026-12-18", dividends: 54, notFound: [] };

describe("refreshResponse", () => {
  it("runs the refresh with the right secret, and answers with its summary, uncached", async () => {
    const run = vi.fn(async () => done);
    const res = await refreshResponse(`Bearer ${SECRET}`, SECRET, run);
    expect(run).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual(done);
  });

  it("refuses a missing or wrong secret with a 401, without running", async () => {
    for (const header of [null, "", "Bearer", `Bearer ${SECRET}x`, SECRET, `Basic ${SECRET}`]) {
      const run = vi.fn(async () => done);
      const res = await refreshResponse(header, SECRET, run);
      expect(res.status).toBe(401);
      expect(run).not.toHaveBeenCalled();
    }
  });

  it("is off (503) when no secret is configured, even for an empty header", async () => {
    const run = vi.fn(async () => done);
    expect((await refreshResponse("Bearer ", "", run)).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it("answers 409 while a run is going, and 502 when the fetch failed", async () => {
    const running = await refreshResponse(`Bearer ${SECRET}`, SECRET, async () => ({
      status: "running",
      startedAt: "2026-12-21T12:00:00Z",
    }));
    expect(running.status).toBe(409);
    const failed = await refreshResponse(`Bearer ${SECRET}`, SECRET, async () => ({
      status: "failed",
      error: "Massive answered 500",
    }));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ status: "failed", error: "Massive answered 500" });
  });
});
