import type { Closes, MarketData } from "../../core/application/dividendPorts";
import type { DividendRecord } from "../../core/domain/dividends";
import { addDays } from "../../core/domain/dates";

// Massive (formerly Polygon.io), free plan. Checked on 2026-12-21: about 5 calls a
// minute, a 429 with no Retry-After past that; /stocks/v1/dividends takes every
// ticker in one call and includes declared dividends not yet paid; grouped daily
// gives every ticker's close in one call. So a day's fetch is 2 calls.

const BASE_URL = "https://api.massive.com";
const RETRIES = 5;
const RATE_LIMIT_WAIT_MS = 60_000;
/** Between grouped-daily calls over a holiday: stays under 5 calls a minute. */
const STEP_BACK_WAIT_MS = 13_000;
/** Weekdays to look back for a trading day (a holiday, or a long weekend). */
const MAX_WEEKDAYS = 5;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

type Options = {
  apiKey: string;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
};

type DividendRow = {
  ticker: string;
  ex_dividend_date: string;
  pay_date?: string | null;
  declaration_date?: string | null;
  cash_amount: number;
  frequency?: number | null;
  distribution_type?: string | null;
};

type Page<T> = { results?: T[]; next_url?: string };

export class MassiveMarketData implements MarketData {
  private readonly apiKey: string;
  private readonly fetch: Fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: Options) {
    this.apiKey = options.apiKey;
    this.fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async dividends(tickers: string[], since: string): Promise<DividendRecord[]> {
    if (tickers.length === 0) return [];
    // Commas unescaped, as the API's docs write them.
    let url: string | undefined =
      `${BASE_URL}/stocks/v1/dividends?ticker.any_of=${tickers.map(encodeURIComponent).join(",")}` +
      `&ex_dividend_date.gte=${since}&limit=5000`;
    const rows: DividendRow[] = [];
    while (url) {
      const page: Page<DividendRow> = await this.get(url);
      rows.push(...(page.results ?? []));
      url = page.next_url;
      // The key goes with every request: never follow a link off the API's host.
      if (url && !url.startsWith(`${BASE_URL}/`)) throw new Error("Massive sent a next_url on another host.");
    }
    return rows.map((r) => ({
      ticker: r.ticker,
      exDividendDate: r.ex_dividend_date,
      payDate: r.pay_date ?? null,
      declarationDate: r.declaration_date ?? null,
      cashAmount: r.cash_amount,
      frequency: r.frequency ?? null,
      distributionType: r.distribution_type ?? null,
    }));
  }

  async closes(tickers: string[], latestDay: string): Promise<Closes | null> {
    const wanted = new Set(tickers);
    let day = latestDay;
    for (let tried = 0; tried < MAX_WEEKDAYS; ) {
      if (isWeekend(day)) {
        day = addDays(day, -1);
        continue;
      }
      if (tried > 0) await this.sleep(STEP_BACK_WAIT_MS);
      tried++;
      const page: Page<{ T: string; c: number }> = await this.get(
        `${BASE_URL}/v2/aggs/grouped/locale/us/market/stocks/${day}?adjusted=true`,
      );
      if (page.results?.length) {
        const closes = new Map(page.results.filter((r) => wanted.has(r.T)).map((r) => [r.T, r.c] as const));
        return { asOf: day, closes };
      }
      day = addDays(day, -1);
    }
    return null;
  }

  /** GET with the key in a header; waits a minute and retries on a 429. */
  private async get<T>(url: string): Promise<T> {
    if (!this.apiKey) throw new Error("MASSIVE_API_KEY isn't set.");
    const path = new URL(url).pathname;
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetch(url, { headers: { Authorization: `Bearer ${this.apiKey}` } });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429 && attempt < RETRIES) {
        await this.sleep(RATE_LIMIT_WAIT_MS);
        continue;
      }
      const detail = (await res.text().catch(() => "")).replaceAll(this.apiKey, "<key>").slice(0, 200);
      throw new Error(`Massive answered ${res.status} for ${path}: ${detail}`);
    }
  }
}

function isWeekend(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}
