import { dividendRefreshSecret, dividendServices } from "@/composition";
import { refreshResponse } from "../_lib/refresh";

// POST /api/refresh with "Authorization: Bearer <DIVIDENDS_REFRESH_SECRET>":
// fetches the previous trading day's closes and the dividends (dividend-tracker-refresh.timer,
// 7:00 AM Eastern).
export async function POST(request: Request) {
  return refreshResponse(request.headers.get("authorization"), dividendRefreshSecret(), () =>
    dividendServices().refreshMarketData(),
  );
}
