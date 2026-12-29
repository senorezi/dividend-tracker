#!/usr/bin/env bash
# Checks what each account can do in Postgres, by trying it: the website changes rows but no
# table, the backup only reads, neither opens another project's database, and no other
# project's account opens this one. Keeps nothing it does. Run by deploy.sh; by hand:
# scripts/check-rights.sh
#
# Each attempt must be refused for the expected reason: "Postgres isn't running" is a
# failure too, but it isn't a wall.
set -euo pipefail
cd /

as() { # account, database, SQL
  sudo -u "$1" psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --host="${PGHOST:-/run/postgresql}" --dbname="$2" --command="$3" 2>&1
}

fail() {
  echo "check-rights: FAILED: $1" >&2
  exit 1
}

allowed() { # account, what, SQL
  local output
  output=$(as "$1" dividends "$3") || fail "$1 can't $2: $output"
}

refused() { # account, what, expected message, database, SQL
  local output
  if output=$(as "$1" "$4" "$5"); then fail "$1 can $2"; fi
  [[ $output == *"$3"* ]] || fail "couldn't tell whether $1 can $2: $output"
}

# Everything the site does, on an account numbered 0, which no real one has. Naming the
# numbers keeps the counters where they are.
allowed dividends "read and change rows" "
  BEGIN READ WRITE;
  LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO accounts (id, name, created_at) VALUES (0, 'check-rights', now());
  UPDATE accounts SET name = 'check-rights 2' WHERE id = 0;
  INSERT INTO holdings VALUES (0, 'CHECK', 1, 1, now());
  UPDATE holdings SET shares = 2 WHERE account_id = 0;
  DELETE FROM holdings WHERE account_id = 0;
  DELETE FROM accounts WHERE id = 0;
  INSERT INTO prices VALUES ('check-rights', 1, now(), 'ok', now());
  UPDATE prices SET close = 2 WHERE ticker = 'check-rights';
  INSERT INTO dividends (ticker, ex_dividend_date, cash_amount) VALUES ('check-rights', now(), 1);
  UPDATE dividends SET cash_amount = 2 WHERE ticker = 'check-rights';
  DELETE FROM dividends WHERE ticker = 'check-rights';
  INSERT INTO refresh_runs (id, started_at) VALUES (0, now());
  UPDATE refresh_runs SET finished_at = now() WHERE id = 0;
  ROLLBACK"
allowed dividends-backup "read the holdings" "SELECT count(*) FROM holdings"

# These ask for a transaction that may write, which any account can do: the right must be
# missing too.
for table in accounts holdings prices dividends refresh_runs; do
  refused dividends "drop $table" "must be owner of table $table" dividends \
    "BEGIN READ WRITE; DROP TABLE $table CASCADE; ROLLBACK"
  refused dividends "empty $table at once" "permission denied for table $table" dividends \
    "BEGIN READ WRITE; TRUNCATE $table CASCADE; ROLLBACK"
  refused dividends-backup "change $table" "permission denied for table $table" dividends \
    "BEGIN READ WRITE; DELETE FROM $table; ROLLBACK"
done
refused dividends "make a table" "permission denied for schema public" dividends \
  "BEGIN READ WRITE; CREATE TABLE public.wall (n integer); ROLLBACK"
refused dividends "write without asking to" "read-only transaction" dividends \
  "DELETE FROM accounts WHERE id = 0"

# The other projects' databases, whatever they are today. Their tests' throwaway ones hold
# only made-up data.
others=$(as dividends dividends "SELECT datname FROM pg_database WHERE NOT datistemplate
  AND datname NOT IN ('dividends', 'postgres') AND datname NOT LIKE '%\_test\_%' ORDER BY 1") ||
  fail "couldn't list the databases: $others"
for other in $others; do
  for account in dividends dividends-backup; do
    refused "$account" "open $other" "permission denied for database \"$other\"" "$other" "SELECT 1"
  done
done
strangers=$(as dividends dividends "SELECT rolname FROM pg_roles WHERE rolcanlogin AND NOT rolsuper
  AND rolname NOT IN ('dividends', 'dividends-owner', 'dividends-backup')
  AND has_database_privilege(oid, 'dividends', 'CONNECT')") || fail "couldn't list the accounts: $strangers"
[ -z "$strangers" ] || fail "other accounts can open dividends: ${strangers//$'\n'/, }"

echo "check-rights: the website changes rows but no table, the backup only reads, and the other databases are closed (${others//$'\n'/, })"
