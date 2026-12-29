-- Run by server-setup.sh as postgres. Safe to repeat: each part is made only if missing.
-- No passwords: every role connects over the local socket as the system account of the
-- same name (Ubuntu's default pg_hba.conf: "local all all peer").

-- Owns the tables, and is used only by deploy.sh. CREATEDB is for the tests, which run in
-- throwaway databases next to this one.
SELECT 'CREATE ROLE "dividends-owner" LOGIN CREATEDB'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dividends-owner') \gexec

-- The website. What it may read and change is in web-grants.sql, once the tables exist. Its
-- transactions are read-only unless they say otherwise, and a query over 5 seconds is cancelled.
SELECT 'CREATE ROLE dividends LOGIN CONNECTION LIMIT 10'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dividends') \gexec
ALTER ROLE dividends SET default_transaction_read_only = on;
ALTER ROLE dividends SET statement_timeout = '5s';

-- The nightly backup reads every table and changes none.
SELECT 'CREATE ROLE "dividends-backup" LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dividends-backup') \gexec
GRANT pg_read_all_data TO "dividends-backup";

-- Postgres's own C.UTF-8, not the operating system's: an Ubuntu upgrade can change how the
-- system sorts text, which would corrupt the indexes on text columns.
SELECT $$CREATE DATABASE dividends OWNER "dividends-owner" TEMPLATE template0 ENCODING 'UTF8'
         LOCALE_PROVIDER builtin BUILTIN_LOCALE 'C.UTF-8' LC_COLLATE 'C' LC_CTYPE 'C'$$
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'dividends') \gexec

-- Only the accounts named here may connect. This also keeps out the other projects' backup
-- accounts, which can read every table of any database they can connect to.
REVOKE ALL ON DATABASE dividends FROM PUBLIC;
GRANT CONNECT ON DATABASE dividends TO dividends, "dividends-backup";
