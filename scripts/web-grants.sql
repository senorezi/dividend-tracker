-- What the website may read and change. Run by deploy.sh as dividends-owner, which owns the
-- tables, after each migration. Safe to repeat: it takes everything back first, so a line
-- removed here is a right removed there. check-rights.sh tries them out.
BEGIN;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM dividends;
GRANT USAGE ON SCHEMA public TO dividends;

-- The owner's accounts and holdings
GRANT SELECT, INSERT, UPDATE, DELETE ON accounts, holdings TO dividends;

-- What the daily fetch saves. It replaces a ticker's dividends; nothing removes a price or a log entry.
GRANT SELECT, INSERT, UPDATE, DELETE ON dividends TO dividends;
GRANT SELECT, INSERT, UPDATE ON prices, refresh_runs TO dividends;
COMMIT;
