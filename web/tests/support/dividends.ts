import type { DividendRecord } from "@/core/domain/dividends";

/** A quarterly dividend, made up. */
export function div(ticker: string, exDividendDate: string, cashAmount: number): DividendRecord {
  return {
    ticker,
    exDividendDate,
    payDate: "2027-01-15",
    declarationDate: null,
    cashAmount,
    frequency: 4,
    distributionType: "recurring",
  };
}
