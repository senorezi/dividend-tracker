import { connection } from "next/server";
import { authServices, siteUrl } from "@/composition";
import { signInResponse } from "../../_lib/auth";

// GET /api/auth/google: the "Sign in with Google" button. Sets a 10-minute cookie with the
// sign-in's state, nonce and PKCE verifier, and sends the browser to Google.
export async function GET() {
  await connection(); // fresh random values on every request, never at build time
  return signInResponse(authServices(), siteUrl());
}
