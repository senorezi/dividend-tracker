import { timingSafeEqual } from "node:crypto";
import type { RefreshSummary } from "@/core/application/dividendUseCases";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Whether an Authorization header carries the secret, compared in constant time. */
function hasSecret(authorization: string | null, secret: string): boolean {
  const given = Buffer.from(authorization ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const STATUS: Record<RefreshSummary["status"], number> = { done: 200, running: 409, failed: 502 };

/**
 * The daily fetch's endpoint, started by dividend-tracker-refresh.timer on the server (Caddy
 * refuses the path from outside). 503 when no secret is configured, 401 without the
 * right one; then the run's summary: 200 done, 409 already running, 502 failed, so
 * curl -f fails the systemd job when the fetch did.
 */
export async function refreshResponse(
  authorization: string | null,
  secret: string,
  run: () => Promise<RefreshSummary>,
): Promise<Response> {
  if (!secret) {
    return Response.json({ error: "The refresh isn't configured." }, { status: 503, headers: NO_STORE });
  }
  if (!hasSecret(authorization, secret)) {
    return Response.json({ error: "Not allowed." }, { status: 401, headers: NO_STORE });
  }
  const summary = await run();
  return Response.json(summary, { status: STATUS[summary.status], headers: NO_STORE });
}
