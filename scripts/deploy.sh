#!/usr/bin/env bash
# Updates the server to GitHub's main branch: pull, install, test, build, restart.
# On the server, as deploy: /srv/dividend-tracker/scripts/deploy.sh
#
# The site is briefly unavailable while it restarts. If a test or the build fails, the
# script stops before the restart; the running site keeps serving, but run the script
# again after fixing, because node_modules and .next may be half-updated.
set -euo pipefail
cd /srv/dividend-tracker

git fetch --quiet origin main
git merge --ff-only --quiet origin/main
echo "== code: $(git log -1 --format='%h %s')"

echo "== install, test, build"
cd web
export NEXT_TELEMETRY_DISABLED=1
npm ci --no-audit --no-fund --loglevel=error
npm test -- --reporter=dot
npm run build

echo "== restart"
sudo systemctl restart dividend-tracker-web
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:3001/api/portfolio; then
    echo "== deployed: the site answers"
    exit 0
  fi
  sleep 1
done
echo "== the site didn't answer within 30 seconds: journalctl -u dividend-tracker-web -n 50" >&2
exit 1
