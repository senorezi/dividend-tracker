// The sample portfolio visitors see when they aren't signed in. The tickers are
// real and get real prices and dividends from the daily fetch; the shares and
// costs are made up. O pays monthly and BRK.B pays no dividend, so the first
// account shows every state of the table and the chart. The second holds only
// tickers from the first, with its own shares and costs.

import type { AccountHoldings } from "./dividends";

export const DEMO_ACCOUNTS: readonly AccountHoldings[] = [
  {
    id: 1,
    name: "Individual Brokerage",
    holdings: [
      { ticker: "KO", shares: 120, avgCost: 58.4 },
      { ticker: "JNJ", shares: 40, avgCost: 152.1 },
      { ticker: "O", shares: 200, avgCost: 54.75 },
      { ticker: "VZ", shares: 150, avgCost: 39.2 },
      { ticker: "MSFT", shares: 25, avgCost: 310.5 },
      { ticker: "BRK.B", shares: 10, avgCost: 350 },
    ],
  },
  {
    id: 2,
    name: "Roth IRA",
    holdings: [
      { ticker: "KO", shares: 60, avgCost: 61.25 },
      { ticker: "O", shares: 85, avgCost: 51.3 },
      { ticker: "VZ", shares: 70, avgCost: 41.8 },
    ],
  },
];
