import { connection } from "next/server";
import { siteUrl } from "@/composition";
import { signOutResponse } from "../../_lib/auth";

// POST /api/auth/sign-out: the "Sign out" form. Clears the session cookie.
export async function POST() {
  await connection();
  return signOutResponse(siteUrl());
}
