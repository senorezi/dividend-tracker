// The browser's calls to change holdings. Each answers with the whole portfolio, so the
// page redraws from one response. Never cached.
import type { Holding, Portfolio } from "@/core/domain/dividends";
import { HOLDINGS_API } from "@/lib/routes";

const URL_BASE = HOLDINGS_API;

async function send(input: string, init: RequestInit): Promise<Portfolio> {
  let res: Response;
  try {
    res = await fetch(input, { ...init, cache: "no-store" });
  } catch {
    throw new Error("Couldn’t reach the site. Check your connection and try again.");
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("You’re signed out. Sign in again to change holdings.");
  if (!res.ok) throw new Error(body.error ?? `Something went wrong (${res.status}). Please try again.`);
  return body as Portfolio;
}

/** Adds a holding, or changes one you have. */
export function putHolding(holding: Holding): Promise<Portfolio> {
  return send(URL_BASE, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(holding),
  });
}

export function deleteHolding(ticker: string): Promise<Portfolio> {
  return send(`${URL_BASE}?ticker=${encodeURIComponent(ticker)}`, { method: "DELETE" });
}
