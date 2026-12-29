#!/usr/bin/env bash
# Nightly backup of the dividends database, newest 7 kept. Runs as dividends-backup from
# dividend-tracker-backup.service (timer: 3:40 AM Eastern).
# By hand: sudo systemctl start dividend-tracker-backup
# To restore, see docs/dividend-tracker.md, "Restore a backup".
set -euo pipefail

host=${PGHOST:-/run/postgresql}
database=${DIVIDENDS_DATABASE:-dividends}
dir=${BACKUP_DIR:-/var/lib/dividend-tracker/backups}
file=${DIVIDENDS_DB:-/var/lib/dividend-tracker/data/dividends.db}
keep=7
stamp=$(date -u +%Y-%m-%dT%H%M%SZ)

keep_newest() { # name pattern. :? stops the script if a name is ever empty.
  find "$dir" -maxdepth 1 -name "$1" -printf '%f\n' | sort -r | tail -n +$((keep + 1)) |
    while read -r old; do rm -f "${dir:?}/${old:?}"; done
  find "$dir" -maxdepth 1 -name "$1" | wc -l
}

# Under another name first, so an unfinished file never counts as a backup. pg_restore then
# reads all of it back, without a database, to prove it's complete, and the holdings are
# counted in what it read.
pg_dump --host="$host" --format=custom --file="$dir/unfinished.dump" "$database"
pg_restore --file=/dev/null "$dir/unfinished.dump"
holdings=$(pg_restore --data-only --table=holdings --file=- "$dir/unfinished.dump" |
  awk '/^COPY public.holdings /{on = 1; next} $0 == "\\."{on = 0} on{n++} END{print n + 0}')
mv "$dir/unfinished.dump" "$dir/dividends-$stamp.dump"
echo "backup: dividends-$stamp.dump ($holdings holdings); $(keep_newest 'dividends-*.dump') kept"

# dividends.db too, until it's removed (phase 4 of docs/updates/2026-12-28-postgres-plan.md):
# it's the way back. SQLite's own backup, a consistent copy even while the website is
# writing, made in the service's private /tmp, which systemd deletes with the service.
[ -e "$file" ] || exit 0
tmp=$(mktemp -d)/dividends.db
sqlite3 -readonly "$file" ".backup '$tmp'"
check=$(sqlite3 -readonly "$tmp" 'pragma integrity_check')
if [ "$check" != ok ]; then
  echo "the backup of dividends.db failed the integrity check: $check" >&2
  exit 1
fi
holdings=$(sqlite3 -readonly "$tmp" 'select count(*) from holdings')
gzip -6 -c "$tmp" >"$dir/unfinished.gz"
mv "$dir/unfinished.gz" "$dir/dividends-$stamp.db.gz"
echo "backup of the old file: dividends-$stamp.db.gz ($holdings holdings); $(keep_newest 'dividends-*.db.gz') kept"
