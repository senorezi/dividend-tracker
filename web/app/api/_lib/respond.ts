import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { InvalidInputError } from "@/core/application/errors";

// Every response may hold the owner's holdings or set cookies: never stored by Cloudflare
// or the browser, so one visitor's response can't be served to another.
export const PRIVATE_CACHE_CONTROL = "private, no-store";

const headers = { "Cache-Control": PRIVATE_CACHE_CONTROL };

/**
 * Waits for a route's work and turns the result into a response, every one "private, no-store":
 * - success: 200 JSON
 * - bad input (ZodError, or a use case's InvalidInputError): 400 with what to fix
 * - Next.js's own signals (such as "this route can't be prerendered"): rethrown for Next.js to handle
 * - anything else: 500 with a generic message; the details go to the server log only,
 *   because error messages can include file paths and SQL.
 */
export async function respondPrivate(work: () => unknown): Promise<Response> {
  try {
    return Response.json(await work(), { headers });
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof ZodError) {
      return Response.json({ error: err.issues.map((i) => i.message).join(" ") }, { status: 400, headers });
    }
    if (err instanceof InvalidInputError) {
      return Response.json({ error: err.message }, { status: 400, headers });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong. Please try again later." }, { status: 500, headers });
  }
}
