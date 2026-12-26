import { connection } from "next/server";
import { authServices, siteUrl } from "@/composition";
import { callbackResponse } from "../../../_lib/auth";

// GET /api/auth/google/callback: where Google sends the browser back. Signs in the owner
// (a 30-day session cookie) or sends anyone else to the sign-in page with the reason.
export async function GET(request: Request) {
  // Always at request time: without sign-in settings the answer doesn't read the request,
  // and the build would otherwise save it as a static redirect.
  await connection();
  return callbackResponse(request, authServices(), siteUrl());
}
