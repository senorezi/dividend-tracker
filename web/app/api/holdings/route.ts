import { authServices, dividendServices, siteUrl } from "@/composition";
import { holdingsResponse, type HoldingsDeps } from "../_lib/holdings";

// PUT /api/holdings: add or change a holding in an account (signed in, from this site).
// DELETE /api/holdings?account=2&ticker=KO: remove one.
function deps(): HoldingsDeps {
  return {
    auth: authServices(),
    siteUrl: siteUrl(),
    save: (owner, accountId, holding) => dividendServices().saveHolding(owner, accountId, holding),
    remove: (owner, accountId, ticker) => dividendServices().removeHolding(owner, accountId, ticker),
  };
}

export async function PUT(request: Request) {
  return holdingsResponse(request, deps());
}

export async function DELETE(request: Request) {
  return holdingsResponse(request, deps());
}
