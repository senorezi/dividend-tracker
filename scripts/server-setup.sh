#!/usr/bin/env bash
# One-time (and safe to re-run) server setup, after the repository is cloned to
# /srv/dividend-tracker. Run as root:
#   sudo /srv/dividend-tracker/scripts/server-setup.sh
#
# Installs the accounts, folders, settings files, systemd units and Caddy site file.
# The server's shared base (Caddy's main config, firewall, swap) comes first:
# server/setup.sh in the carl-castillo-portfolio repository. The website starts with
# the first scripts/deploy.sh.
set -euo pipefail
repo=/srv/dividend-tracker
data=/var/lib/dividend-tracker
conf=/etc/dividend-tracker

if [ ! -x /usr/local/sbin/caddy-install.sh ]; then
  echo "the server's shared base is missing: run server/setup.sh from carl-castillo-portfolio first" >&2
  exit 1
fi
if [ ! -e /etc/caddy/certs/portfolio-origin-key.pem ]; then
  echo "missing /etc/caddy/certs/portfolio-origin-key.pem" >&2
  exit 1
fi

# Accounts without a home or a shell: the website's, and the backup's, which can read
# the website's database through its group.
id dividends >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin --user-group dividends
id dividends-backup >/dev/null 2>&1 ||
  useradd --system --no-create-home --shell /usr/sbin/nologin --user-group dividends-backup
usermod -aG dividends dividends-backup

# Folders. The data folder keeps its group on new files (setgid); the website can't
# open the backups.
install -d -m 755 -o root -g root "$data" "$conf"
install -d -m 2770 -o dividends -g dividends "$data/data"
install -d -m 700 -o dividends-backup -g dividends-backup "$data/backups"

# Settings. Each line is added only if it's missing, so edits survive a re-run. Read by
# systemd as root, so no account needs access to the files.
setting() { # file, name, value
  grep -q "^$2=" "$conf/$1" || printf '%s=%s\n' "$2" "$3" >>"$conf/$1"
}
for file in web.env refresh.env backup.env; do
  [ -e "$conf/$file" ] || install -m 600 /dev/null "$conf/$file"
  chown root:root "$conf/$file"
  chmod 600 "$conf/$file"
done
# The website: its database, the Massive key, sign-in with Google (you fill in the empty
# ones), and the key that signs the session cookie (replacing it signs you out).
setting web.env DIVIDENDS_DB "$data/data/dividends.db"
setting web.env SITE_URL https://dividends.carlcastillo.dev
for name in MASSIVE_API_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET AUTH_ALLOWED_EMAIL; do
  setting web.env "$name" ''
done
setting web.env SESSION_SECRET "$(openssl rand -hex 32)"
# The daily fetch: the secret it shares with the website, and an optional health check.
setting refresh.env DIVIDENDS_REFRESH_SECRET "$(openssl rand -hex 32)"
setting refresh.env HEALTHCHECK_REFRESH_URL ''
setting backup.env HEALTHCHECK_BACKUP_URL ''

# The website, the daily fetch and the nightly backup.
install -m 644 "$repo"/deploy/systemd/dividend-tracker-*.service "$repo"/deploy/systemd/dividend-tracker-*.timer \
  /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet dividend-tracker-web.service
systemctl enable --quiet --now dividend-tracker-refresh.timer dividend-tracker-backup.timer

# Caddy: checks the whole config before switching to it.
/usr/local/sbin/caddy-install.sh "$repo/deploy/dividend-tracker.caddy"

echo "server-setup: done"
