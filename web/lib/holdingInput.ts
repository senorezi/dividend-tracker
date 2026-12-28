// What a holding may be, for the page's form and the API alike: the form checks before
// sending, and the API checks again (app/api/_lib/holdings.ts). Plain zod, no React.
import { z } from "zod";
import type { Holding } from "@/core/domain/dividends";
import { accountId } from "./accountInput";

const TICKER = /^[A-Z0-9]+(\.[A-Z0-9]+)?$/;

const MESSAGES = {
  ticker: "Up to 10 letters and digits, with at most one dot, such as KO or BRK.B.",
  shares: "Shares must be more than 0 and under a billion, with up to 6 decimals.",
  avgCost: "Avg cost must be from $0 to $1,000,000 per share, with up to 6 decimals.",
};

const ticker = z
  .string(MESSAGES.ticker)
  .transform((value) => value.trim().toUpperCase())
  .pipe(z.string().max(10, MESSAGES.ticker).regex(TICKER, MESSAGES.ticker));

/** Text as typed ("1,250.5", "$58.40") or a number; anything else becomes NaN, which fails. */
function toNumber(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim().replace(/^\$/, "").replaceAll(",", "");
  return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : Number.NaN;
}

const atMostSixDecimals = (n: number) => Number(n.toFixed(6)) === n;

const shares = z.preprocess(
  toNumber,
  z
    .number(MESSAGES.shares)
    .gt(0, MESSAGES.shares)
    .lt(1_000_000_000, MESSAGES.shares)
    .refine(atMostSixDecimals, MESSAGES.shares),
);

const avgCost = z.preprocess(
  toNumber,
  z
    .number(MESSAGES.avgCost)
    .min(0, MESSAGES.avgCost)
    .max(1_000_000, MESSAGES.avgCost)
    .refine(atMostSixDecimals, MESSAGES.avgCost),
);

/** A holding, as the form has it. */
export const HoldingInput = z.object({ ticker, shares, avgCost });

/** The body of PUT /api/holdings: a holding and the account it's in. */
export const HoldingBody = HoldingInput.extend({ accountId });

/** The query of DELETE /api/holdings?account=2&ticker=KO. */
export const HoldingQuery = z.object({ account: accountId, ticker });

/** The form's three fields, as typed. */
export type HoldingFields = { ticker: string; shares: string; avgCost: string };

export type HoldingCheck =
  | { ok: true; holding: Holding }
  | { ok: false; errors: Partial<Record<keyof HoldingFields, string>> };

/**
 * The form's check before it sends: the holding, or a message per wrong field. When
 * adding, `existing` lists the tickers the account holds, since adding one again would quietly
 * replace it.
 */
export function checkHolding(fields: HoldingFields, existing: readonly string[] = []): HoldingCheck {
  const parsed = HoldingInput.safeParse(fields);
  if (!parsed.success) {
    const errors: Partial<Record<keyof HoldingFields, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof HoldingFields;
      errors[key] ??= issue.message;
    }
    return { ok: false, errors };
  }
  const holding = parsed.data;
  if (existing.includes(holding.ticker)) {
    return { ok: false, errors: { ticker: `${holding.ticker} is already in this account. Use Edit to change it.` } };
  }
  return { ok: true, holding };
}
