// Sends a change. Every one answers with the whole portfolio, so the page redraws from
// one response. Never cached.
import type { Portfolio } from "@/core/domain/dividends";

export async function send(path: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<Portfolio> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Couldn’t reach the site. Check your connection and try again.");
  }
  const answer = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("You’re signed out. Sign in again to make changes.");
  if (!res.ok) throw new Error(answer.error ?? `Something went wrong (${res.status}). Please try again.`);
  return answer as Portfolio;
}
