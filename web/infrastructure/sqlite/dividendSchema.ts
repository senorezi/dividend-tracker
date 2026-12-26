// dividends.db: the Dividend Tracker's own database. The website owns this
// schema (Python never opens the file), and creates the tables on first open.
// Separate from public.db and the private email database on purpose: tracker
// publish never sees it, so holdings can't reach the public data.

export const DIVIDEND_SCHEMA = `
CREATE TABLE IF NOT EXISTS holdings (
  ticker     TEXT PRIMARY KEY,   -- "KO", "BRK.B"
  shares     REAL NOT NULL,      -- fractional shares allowed
  avg_cost   REAL NOT NULL,      -- per share, USD
  updated_at TEXT NOT NULL       -- ISO 8601 UTC
);

CREATE TABLE IF NOT EXISTS prices (
  ticker     TEXT PRIMARY KEY,
  close      REAL,               -- NULL when the API never had a close for it
  as_of      TEXT,               -- the trading day of the close, YYYY-MM-DD
  status     TEXT NOT NULL,      -- ok | not_found (the latest fetch had no close)
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dividends (
  ticker            TEXT NOT NULL,
  ex_dividend_date  TEXT NOT NULL,
  pay_date          TEXT,
  declaration_date  TEXT,
  cash_amount       REAL NOT NULL,  -- per share
  frequency         INTEGER,        -- payments a year; 0 irregular
  distribution_type TEXT NOT NULL,  -- recurring | special | ... ('' when unknown)
  PRIMARY KEY (ticker, ex_dividend_date, distribution_type)
);

CREATE TABLE IF NOT EXISTS refresh_runs (
  id          INTEGER PRIMARY KEY,
  started_at  TEXT NOT NULL,
  finished_at TEXT,               -- NULL while running, or if the run died
  tickers     INTEGER,
  not_found   TEXT,               -- JSON array of tickers without a close
  error       TEXT
);
`;
