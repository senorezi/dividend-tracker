import { authServices, dividendServices, siteUrl } from "@/composition";
import { holdingsResponse, type HoldingsDeps } from "../_lib/holdings";

// PUT /api/holdings: add or change a holding (signed in, from this site).
// DELETE /api/holdings?ticker=KO: remove one.
function deps(): HoldingsDeps {
  return {
    auth: authServices(),
    siteUrl: siteUrl(),
    save: (owner, holding) => dividendServices().saveHolding(owner, holding),
    remove: (owner, ticker) => dividendServices().removeHolding(owner, ticker),
  };
}

export async function PUT(request: Request) {
  return holdingsResponse(request, deps());
}

export async function DELETE(request: Request) {
  return holdingsResponse(request, deps());
}
