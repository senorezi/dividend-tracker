#!/usr/bin/env bash
# Writes the Kubernetes files to the branch "live", with this commit as the version to run.
# On the new server, k3s follows that branch. Run by .github/workflows/cd.yml after the image
# is uploaded. Each deploy is one commit there, so its history is the list of deploys.
set -euo pipefail

version=$(git rev-parse HEAD)
file=deploy/k8s/kustomization.yaml
live=$(mktemp -d)
trap 'git worktree remove --force "$live"' EXIT

# --exit-code answers 2 when there's no such branch: the first time.
found=0
git ls-remote --exit-code --heads origin live >/dev/null || found=$?
if [ "$found" = 0 ]; then
  git fetch --quiet origin live
  git worktree add --quiet --detach "$live" FETCH_HEAD
  # Two merges close together: the older one may finish last, and must not win.
  running=$(sed -n 's/^ *newTag: *//p' "$live/$file")
  if [ "$running" != "$version" ] && git merge-base --is-ancestor "$version" "$running" 2>/dev/null; then
    echo "live: already on a newer version, ${running:0:7}"
    exit 0
  fi
elif [ "$found" = 2 ]; then
  git worktree add --quiet --orphan -b live "$live"
else
  exit "$found"
fi

# Only the Kubernetes files, exactly as they are in this commit.
rm -rf "${live:?}/deploy"
git archive HEAD deploy/k8s | tar --extract --directory="$live"
sed --in-place "s/^\( *newTag:\).*/\1 $version/" "$live/$file"
grep --quiet "newTag: $version\$" "$live/$file"

git -C "$live" add --all
if git -C "$live" diff --cached --quiet; then
  echo "live: already on ${version:0:7}"
  exit 0
fi
git -C "$live" commit --quiet --message="Run ${version:0:7}: $(git log -1 --format=%s)"
git -C "$live" push --quiet origin HEAD:refs/heads/live # refused if someone else pushed meanwhile
echo "live: now on ${version:0:7}"
