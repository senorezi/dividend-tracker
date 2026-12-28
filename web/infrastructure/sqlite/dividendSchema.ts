// dividends.db: the Dividend Tracker's own database. The website owns this schema and
// brings the file up to date when it opens it: each step below runs once, in order, and
// PRAGMA user_version counts the steps done. To change the schema, add a step at the
// end; never edit one that has run on the server.

/** The tables as they were first. A file from before steps were counted already has them. */
const FIRST_TABLES = `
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

/**
 * Accounts: a ticker is unique within one, not overall. SQLite can't change a primary
 * key, so holdings is rebuilt, and what was there goes into the first account.
 */
const ACCOUNTS = `
CREATE TABLE accounts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,  -- never reused, so an old window can't write to a newer account
  name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL       -- ISO 8601 UTC
);
INSERT INTO accounts (id, name, created_at)
  VALUES (1, 'Individual Brokerage', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

CREATE TABLE holdings_new (
  account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  ticker     TEXT NOT NULL,      -- "KO", "BRK.B"
  shares     REAL NOT NULL,      -- fractional shares allowed
  avg_cost   REAL NOT NULL,      -- per share, USD
  updated_at TEXT NOT NULL,      -- ISO 8601 UTC
  PRIMARY KEY (account_id, ticker)
);
INSERT INTO holdings_new (account_id, ticker, shares, avg_cost, updated_at)
  SELECT 1, ticker, shares, avg_cost, updated_at FROM holdings;
DROP TABLE holdings;
ALTER TABLE holdings_new RENAME TO holdings;
`;

export const SCHEMA_STEPS: readonly string[] = [FIRST_TABLES, ACCOUNTS];
