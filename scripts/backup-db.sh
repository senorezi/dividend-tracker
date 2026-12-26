#!/usr/bin/env bash
# Nightly backup of dividends.db, newest 7 kept. Runs as dividends-backup from
# dividend-tracker-backup.service (timer: 3:40 AM Eastern).
# By hand: sudo systemctl start dividend-tracker-backup
# To restore, see docs/dividend-tracker.md, "Server".
set -euo pipefail

src=${DIVIDENDS_DB:-/var/lib/dividend-tracker/data/dividends.db}
dir=${BACKUP_DIR:-/var/lib/dividend-tracker/backups}
keep=7
stamp=$(date -u +%Y-%m-%dT%H%M%SZ)

# SQLite's backup: a consistent copy even while the website is writing. It's made in
# the service's private /tmp, which systemd deletes with the service.
tmp=$(mktemp -d)/dividends.db
sqlite3 -readonly "$src" ".backup '$tmp'"
check=$(sqlite3 -readonly "$tmp" 'pragma integrity_check')
if [ "$check" != ok ]; then
  echo "backup failed the integrity check: $check" >&2
  exit 1
fi
holdings=$(sqlite3 -readonly "$tmp" 'select count(*) from holdings')

# Compressed under another name first, so a half-written file never counts as a backup.
gzip -6 -c "$tmp" >"$dir/unfinished.gz"
mv "$dir/unfinished.gz" "$dir/dividends-$stamp.db.gz"

# Keep the newest $keep. :? stops the script if a name is ever empty.
find "$dir" -maxdepth 1 -name 'dividends-*.db.gz' -printf '%f\n' | sort -r | tail -n +$((keep + 1)) |
  while read -r old; do rm -f "${dir:?}/${old:?}"; done

echo "backup: dividends-$stamp.db.gz ($holdings holdings); $(find "$dir" -maxdepth 1 -name 'dividends-*.db.gz' | wc -l) kept"
