import { connection } from "next/server";
import { authServices, dividendServices } from "@/composition";
import { portfolioResponse } from "../_lib/portfolio";

// GET /api/portfolio: the owner's holdings when signed in, the sample
// otherwise, priced from the latest daily fetch. Always "private, no-store": Cloudflare
// caches /api/, and this can hold the owner's holdings.
export async function GET(request: Request) {
  await connection(); // read the cookie and the database on every request, never at build time
  return portfolioResponse(request.headers.get("cookie"), authServices(), (owner) =>
    dividendServices().getPortfolio(owner),
  );
}
