#!/usr/bin/env bash
# One time only: brings the settings and dividends.db over from Past Discounts' website,
# where this project ran until the move. Delete this script afterwards. As root, after
# server-setup.sh and before the first deploy.sh:
#   sudo /srv/dividend-tracker/scripts/move-from-past-discounts.sh
#
# The old copy isn't changed, except that its daily fetch stops. To go back:
#   systemctl enable --now dividend-refresh.timer
# Holdings changed on the old site after this runs are NOT brought over.
set -euo pipefail
old_env=/etc/discount-tracker/web.env
old_db=/var/lib/discount-tracker/dividends/dividends.db
conf=/etc/dividend-tracker
db=/var/lib/dividend-tracker/data/dividends.db

if [ ! -e "$conf/backup.env" ] || [ ! -d "${db%/*}" ]; then
  echo "move: run scripts/server-setup.sh first" >&2
  exit 1
fi
if [ -e "$db" ]; then
  echo "move: $db already exists; not overwriting it" >&2
  exit 1
fi

# Settings, by name only: values are never printed.
umask 077
copy() { # old name, new file, new name
  local value
  value=$(sed -n "s/^$1=//p" "$old_env" | tail -n 1)
  if [ -z "$value" ]; then
    echo "move: $1 is empty in the old settings"
    return
  fi
  { grep -v "^$3=" "$conf/$2" || true; printf '%s=%s\n' "$3" "$value"; } >"$conf/$2.new"
  mv "$conf/$2.new" "$conf/$2"
  echo "move: $3 copied"
}
for name in MASSIVE_API_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET AUTH_ALLOWED_EMAIL; do
  copy "$name" web.env "$name"
done
copy HEALTHCHECK_DIVIDENDS_URL refresh.env HEALTHCHECK_REFRESH_URL

# The database, with SQLite's own backup. Read as the old site's account, so any side
# files stay that account's.
systemctl disable --quiet --now dividend-refresh.timer
work=$(mktemp -d)
chown web "$work"
runuser -u web -- sqlite3 -readonly "$old_db" ".backup '$work/dividends.db'"
# From here the copy is opened normally, not -readonly: a read-only connection would
# leave -wal and -shm files behind.
check=$(sqlite3 "$work/dividends.db" 'pragma integrity_check')
if [ "$check" != ok ]; then
  echo "move: the copy in $work failed the integrity check: $check" >&2
  echo "move: nothing was installed; the old fetch is stopped (see the top of this script)" >&2
  exit 1
fi
for table in holdings prices dividends refresh_runs; do
  echo "move: $table: $(sqlite3 "$work/dividends.db" "select count(*) from $table") rows"
done
# Moved, not copied: no second copy of the holdings stays in /tmp.
chown dividends:dividends "$work/dividends.db"
chmod 660 "$work/dividends.db"
mv "$work/dividends.db" "$db"
rmdir "$work"

echo "move: done; next, scripts/deploy.sh"
