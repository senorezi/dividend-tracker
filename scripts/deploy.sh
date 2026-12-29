#!/usr/bin/env bash
# Updates the server to GitHub's main branch: pull, install, test, build, migrate, restart.
# On the server, as deploy: /srv/dividend-tracker/scripts/deploy.sh
#
# The site is briefly unavailable while it restarts. If a test or the build fails, the
# script stops before the database and the restart; the running site keeps serving, but run
# the script again after fixing, because node_modules and .next may be half-updated.
set -euo pipefail
cd /srv/dividend-tracker
socket='host=/run/postgresql&user=dividends-owner'

git fetch --quiet origin main
git merge --ff-only --quiet origin/main
echo "== code: $(git log -1 --format='%h %s')"

echo "== install"
export NEXT_TELEMETRY_DISABLED=1
(cd web && npm ci --no-audit --no-fund --loglevel=error)

# As dividends-owner, in throwaway databases on this Postgres. That account has no home and
# can't write in this folder, so vitest keeps no cache, and its token goes in a temporary one.
echo "== test"
vitest_data=$(sudo -u dividends-owner mktemp -d)
trap 'sudo -u dividends-owner rm -rf -- "$vitest_data"' EXIT
(cd web && sudo -u dividends-owner env "XDG_DATA_HOME=$vitest_data" \
  "DIVIDENDS_TEST_DATABASE_URL=postgresql:///dividends?$socket" \
  node node_modules/vitest/vitest.mjs run --reporter=dot --configLoader=runner --cache=false --fsModuleCache=false)

echo "== build"
(cd web && npm run build)

echo "== migrate"
sudo -u dividends-owner env "DIVIDENDS_DATABASE_URL=postgresql:///dividends?$socket" node web/database/migrate.mjs
sudo -u dividends-owner psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --host=/run/postgresql \
  --file=scripts/web-grants.sql dividends
scripts/check-rights.sh

echo "== restart"
sudo systemctl restart dividend-tracker-web
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:3001/api/portfolio 2>/dev/null; then
    echo "== deployed: the site answers"
    exit 0
  fi
  sleep 1
done
echo "== the site didn't answer within 30 seconds: journalctl -u dividend-tracker-web -n 50" >&2
exit 1
