import { describe, expect, it } from "vitest";
import type { PortfolioRow } from "@/core/domain/dividends";
import {
  estimateBasis,
  marketDay,
  nextPayoutCell,
  payoutMath,
  priceCell,
  signInError,
  statusLine,
} from "@/lib/dividendText";

const TODAY = "2026-12-21";

describe("marketDay", () => {
  it("names the weekday, with the year only when it isn't this year", () => {
    expect(marketDay("2026-12-18", TODAY)).toBe("Fri, Dec 18");
    expect(marketDay("2025-12-31", TODAY)).toBe("Wed, Dec 31, 2025");
  });
});

describe("statusLine", () => {
  const ok = { startedAt: "2026-12-21T12:00:00Z", finishedAt: "2026-12-21T12:00:01Z", error: null };

  it("says which close the prices are from", () => {
    expect(statusLine({ pricesAsOf: "2026-12-18", lastRun: ok, today: TODAY })).toEqual({
      text: "Prices as of close Fri, Dec 18.",
      warning: false,
    });
  });

  it("says when the last update failed", () => {
    const failed = { ...ok, error: "Massive answered 500" };
    expect(statusLine({ pricesAsOf: "2026-12-17", lastRun: failed, today: TODAY })).toEqual({
      text: "Prices as of close Thu, Dec 17. The last update failed, so they may be out of date.",
      warning: true,
    });
  });

  it("says when prices are more than 4 days old (the updates stopped)", () => {
    expect(statusLine({ pricesAsOf: "2026-12-17", lastRun: ok, today: TODAY }).warning).toBe(false);
    expect(statusLine({ pricesAsOf: "2026-12-16", lastRun: ok, today: TODAY })).toEqual({
      text: "Prices as of close Wed, Dec 16. They haven't updated since.",
      warning: true,
    });
  });

  it("explains an empty table before the first update", () => {
    expect(statusLine({ pricesAsOf: null, lastRun: null, today: TODAY })).toEqual({
      text: "Prices aren't in yet. They're fetched each morning at 7:00 AM Eastern.",
      warning: false,
    });
    expect(statusLine({ pricesAsOf: null, lastRun: { ...ok, error: "x" }, today: TODAY })).toEqual({
      text: "Prices aren't in yet: the last update failed.",
      warning: true,
    });
  });
});

describe("nextPayoutCell", () => {
  it("shows an announced payment's date, with the year when it's next year", () => {
    expect(
      nextPayoutCell(
        { kind: "announced", payDate: "2027-01-15", exDate: "2026-12-31", perShare: 0.2745, declaredOn: "2026-12-08" },
        TODAY,
      ),
    ).toEqual({ date: "Jan 15, 2027", estimated: false, note: "Announced Dec 8; ex-dividend Dec 31" });
    expect(
      nextPayoutCell({ kind: "announced", payDate: "2026-12-30", exDate: "2026-12-20", perShare: 1, declaredOn: null }, TODAY),
    ).toEqual({ date: "Dec 30", estimated: false, note: "Announced; ex-dividend Dec 20" });
  });

  it("says when only the ex-dividend date is known", () => {
    expect(
      nextPayoutCell({ kind: "announced", payDate: null, exDate: "2027-01-05", perShare: 1, declaredOn: null }, TODAY),
    ).toEqual({ date: "Not announced", estimated: false, note: "Ex-dividend Jan 5, 2027; pay date not announced" });
  });

  it("marks an estimate and says what it repeats", () => {
    expect(
      nextPayoutCell(
        {
          kind: "estimated",
          payDate: "2027-03-15",
          perShare: 0.53,
          basedOn: { payDate: "2026-12-15", exDate: "2026-12-01" },
          lastYear: null,
        },
        TODAY,
      ),
    ).toEqual({ date: "Mar 15, 2027", estimated: true, note: "Estimated: the Dec 15 payment, one period later" });
  });

  it("says when an estimate uses last year's date", () => {
    expect(
      nextPayoutCell(
        {
          kind: "estimated",
          payDate: "2027-04-01",
          perShare: 0.53,
          basedOn: { payDate: "2026-12-15", exDate: "2026-12-01" },
          lastYear: "2026-04-01",
        },
        TODAY,
      ),
    ).toEqual({
      date: "Apr 1, 2027",
      estimated: true,
      note: "Estimated: a year after the Apr 1 payment, with the Dec 15 payment's amount",
    });
  });

  it("says when there's no dividend", () => {
    expect(nextPayoutCell(null, TODAY)).toEqual({ date: "No dividend", estimated: false, note: null });
  });
});

describe("priceCell", () => {
  const row = (over: Partial<PortfolioRow>): PortfolioRow => ({
    ticker: "KO",
    shares: 1,
    avgCost: 1,
    price: 93.38,
    priceAsOf: "2026-12-18",
    priceStatus: "ok",
    value: 93.38,
    cost: 1,
    gain: 92.38,
    gainPct: 9238,
    next: null,
    payout: null,
    ...over,
  });

  it("is the close", () => {
    expect(priceCell(row({}), TODAY)).toEqual({ text: "$93.38", note: null });
  });

  it("waits for the next update for a new ticker", () => {
    expect(priceCell(row({ price: null, priceAsOf: null, priceStatus: "pending" }), TODAY)).toEqual({
      text: "Next update",
      note: "Prices are fetched each morning at 7:00 AM Eastern",
    });
  });

  it("says a ticker wasn't found, keeping an older close when there is one", () => {
    expect(priceCell(row({ price: null, priceAsOf: null, priceStatus: "not_found" }), TODAY)).toEqual({
      text: "Not found",
      note: "The market data has no close for this ticker. Check its spelling.",
    });
    expect(priceCell(row({ price: 92, priceAsOf: "2026-12-17", priceStatus: "not_found" }), TODAY)).toEqual({
      text: "$92.00",
      note: "Not in the latest update; this is the close of Thu, Dec 17",
    });
  });
});

describe("estimateBasis", () => {
  it("names one payment when the date and the amount come from the same one", () => {
    expect(estimateBasis("2026-06-15", "2026-06-15", TODAY)).toBe("a year after the Jun 15 payment");
  });

  it("adds the year when it isn't this year", () => {
    expect(estimateBasis("2026-12-15", "2025-12-29", TODAY)).toBe(
      "a year after the Dec 29, 2025 payment, with the Dec 15 payment's amount",
    );
  });
});

describe("payoutMath", () => {
  it("shows what's multiplied", () => {
    expect(payoutMath({ perShare: 0.2745, shares: 200 })).toBe("$0.2745 × 200 shares");
    expect(payoutMath({ perShare: 0.53, shares: 1 })).toBe("$0.53 × 1 share");
  });
});

describe("signInError", () => {
  it("explains each reason the callback or the sign-in route gives", () => {
    expect(signInError("not-allowed")).toBe("That Google account can’t sign in here. Only the owner’s account can.");
    expect(signInError("failed")).toBe("Sign-in didn’t finish. Please try again.");
    expect(signInError("unavailable")).toBe("Sign-in isn’t set up on this server yet.");
  });

  it("says nothing without a reason, or for one it doesn't know", () => {
    expect(signInError(null)).toBeNull();
    expect(signInError("")).toBeNull();
    expect(signInError("<script>")).toBeNull();
  });
});
