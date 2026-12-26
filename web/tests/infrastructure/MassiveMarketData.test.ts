// The Massive API client, with a fake fetch and responses shaped like the real
// ones of 2026-12-21 (see docs/updates/2026-12-21-dividend-calculator-plan.md).
import { describe, expect, it } from "vitest";
import { MassiveMarketData } from "@/infrastructure/market/MassiveMarketData";

const KEY = "test-key-123";

type Call = { url: string; auth: string | null };

/** A fetch that answers from a list of handlers, in order, and records each call. */
function fakeFetch(answers: ((url: string) => Response)[]) {
  const calls: Call[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, auth: new Headers(init?.headers).get("Authorization") });
    const next = answers.shift();
    if (!next) throw new Error(`unexpected call: ${u}`);
    return next(u);
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) => () => Response.json(body, { status });

function client(fetch: ReturnType<typeof fakeFetch>["fetch"]) {
  const sleeps: number[] = [];
  const market = new MassiveMarketData({
    apiKey: KEY,
    fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { market, sleeps };
}

const KO_ROW = {
  cash_amount: 0.53,
  currency: "USD",
  declaration_date: "2026-10-16",
  distribution_type: "recurring",
  ex_dividend_date: "2026-12-01",
  frequency: 4,
  id: "abc",
  pay_date: "2026-12-15",
  record_date: "2026-12-01",
  ticker: "KO",
};

describe("MassiveMarketData.dividends", () => {
  it("asks for every ticker in one call, with the key in a header and not the URL", async () => {
    const f = fakeFetch([json({ status: "OK", results: [KO_ROW] })]);
    const { market } = client(f.fetch);
    const rows = await market.dividends(["BRK.B", "KO"], "2025-11-16");
    expect(f.calls).toHaveLength(1);
    const url = new URL(f.calls[0].url);
    expect(url.origin + url.pathname).toBe("https://api.massive.com/stocks/v1/dividends");
    expect(url.searchParams.get("ticker.any_of")).toBe("BRK.B,KO");
    expect(url.searchParams.get("ex_dividend_date.gte")).toBe("2025-11-16");
    expect(url.searchParams.get("limit")).toBe("5000");
    expect(f.calls[0].url).not.toContain(KEY);
    expect(f.calls[0].auth).toBe(`Bearer ${KEY}`);
    expect(rows).toEqual([
      {
        ticker: "KO",
        exDividendDate: "2026-12-01",
        payDate: "2026-12-15",
        declarationDate: "2026-10-16",
        cashAmount: 0.53,
        frequency: 4,
        distributionType: "recurring",
      },
    ]);
  });

  it("follows next_url to the end", async () => {
    const next = "https://api.massive.com/stocks/v1/dividends?cursor=page2";
    const f = fakeFetch([
      json({ status: "OK", results: [KO_ROW], next_url: next }),
      json({ status: "OK", results: [{ ...KO_ROW, ex_dividend_date: "2026-09-01" }] }),
    ]);
    const rows = await client(f.fetch).market.dividends(["KO"], "2025-11-16");
    expect(f.calls[1].url).toBe(next);
    expect(rows.map((r) => r.exDividendDate)).toEqual(["2026-12-01", "2026-09-01"]);
  });

  it("refuses a next_url on another host, so the key isn't sent there", async () => {
    const f = fakeFetch([json({ status: "OK", results: [], next_url: "https://example.com/steal" })]);
    await expect(client(f.fetch).market.dividends(["KO"], "2025-11-16")).rejects.toThrow(/next_url/);
    expect(f.calls).toHaveLength(1);
  });

  it("makes no call for no tickers", async () => {
    const f = fakeFetch([]);
    expect(await client(f.fetch).market.dividends([], "2025-11-16")).toEqual([]);
  });

  it("waits a minute and retries on a 429, then gives up after 5 retries", async () => {
    const limited = json({ status: "ERROR", error: "You've exceeded the maximum requests per minute" }, 429);
    const ok = fakeFetch([limited, limited, json({ status: "OK", results: [KO_ROW] })]);
    const first = client(ok.fetch);
    expect(await first.market.dividends(["KO"], "2025-11-16")).toHaveLength(1);
    expect(first.sleeps).toEqual([60_000, 60_000]);

    const never = fakeFetch(Array.from({ length: 6 }, () => limited));
    await expect(client(never.fetch).market.dividends(["KO"], "2025-11-16")).rejects.toThrow(/429/);
    expect(never.calls).toHaveLength(6);
  });

  it("throws on other errors without the key in the message", async () => {
    const f = fakeFetch([json({ status: "ERROR", error: `bad key ${KEY}` }, 401)]);
    const err = await client(f.fetch)
      .market.dividends(["KO"], "2025-11-16")
      .catch((e: Error) => e);
    expect(String(err)).toMatch(/401/);
    expect(String(err)).not.toContain(KEY);
  });
});

describe("MassiveMarketData.closes", () => {
  const grouped = (rows: { T: string; c: number }[]) =>
    json({ status: "OK", resultsCount: rows.length, results: rows.length ? rows : undefined });

  it("takes every close from one grouped-daily call and keeps only the asked tickers", async () => {
    const f = fakeFetch([grouped([{ T: "KO", c: 93.38 }, { T: "BRK.B", c: 576.17 }, { T: "AAPL", c: 1 }])]);
    const result = await client(f.fetch).market.closes(["KO", "BRK.B", "ZZZZQ"], "2026-12-18");
    expect(new URL(f.calls[0].url).pathname).toBe("/v2/aggs/grouped/locale/us/market/stocks/2026-12-18");
    expect(result).toEqual({ asOf: "2026-12-18", closes: new Map([["KO", 93.38], ["BRK.B", 576.17]]) });
  });

  it("skips the weekend without a call, and steps back over a holiday", async () => {
    // Asked on Sunday Dec 27 for Saturday Dec 26: Friday Dec 25 is a holiday, Thursday has closes.
    const f = fakeFetch([grouped([]), grouped([{ T: "KO", c: 93 }])]);
    const { market, sleeps } = client(f.fetch);
    const result = await market.closes(["KO"], "2026-12-26");
    expect(f.calls.map((c) => new URL(c.url).pathname.split("/").at(-1))).toEqual(["2026-12-25", "2026-12-24"]);
    expect(sleeps).toEqual([13_000]);
    expect(result?.asOf).toBe("2026-12-24");
  });

  it("gives up after 5 weekdays without closes", async () => {
    const f = fakeFetch(Array.from({ length: 5 }, () => grouped([])));
    expect(await client(f.fetch).market.closes(["KO"], "2026-12-18")).toBeNull();
    expect(f.calls).toHaveLength(5);
  });
});
