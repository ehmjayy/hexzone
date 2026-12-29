#!/usr/bin/env sh
set -eu

BASE_BRANCH="${1:-main}"
PRS="$(gh pr list --state open --base "$BASE_BRANCH" --json headRefName --jq '.[] | select(.headRefName | startswith("release-please--")) | .headRefName')"
if [ -z "$PRS" ]; then
  echo "No open release-please PRs targeting $BASE_BRANCH."
  exit 0
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git fetch origin "$BASE_BRANCH"

echo "$PRS" | while IFS= read -r branch; do
  [ -z "$branch" ] && continue
  echo "Checking $branch"
  git fetch origin "$branch"

  if git merge-base --is-ancestor "origin/$BASE_BRANCH" "origin/$branch"; then
    echo "  Already up to date with $BASE_BRANCH."
    continue
  fi

  git checkout -B "$branch" "origin/$branch"
  if git rebase "origin/$BASE_BRANCH"; then
    echo "  Rebased cleanly (no conflict to resolve), skipping push."
    git checkout -f "origin/$BASE_BRANCH" --detach
    continue
  fi

  # Only auto-resolve when the sole conflict is .release-please-manifest.json.
  conflicted="$(git diff --name-only --diff-filter=U)"
  if [ "$conflicted" != ".release-please-manifest.json" ]; then
    echo "::warning::Skipping $branch: conflicts outside .release-please-manifest.json ($conflicted)"
    git rebase --abort
    git checkout -f "origin/$BASE_BRANCH" --detach
    continue
  fi

  if ! node -e '
    const { execFileSync } = require("node:child_process");
    const fs = require("node:fs");
    const readStage = (stage) => JSON.parse(execFileSync("git", ["show", `:${stage}:.release-please-manifest.json`], { encoding: "utf8" }));
    const base = readStage(1);
    const ours = readStage(2);
    const theirs = readStage(3);
    const merged = { ...ours };
    const keys = new Set([...Object.keys(base), ...Object.keys(theirs)]);
    for (const key of keys) {
      const inBase = Object.hasOwn(base, key);
      const inTheirs = Object.hasOwn(theirs, key);
      const theirsChanged = inBase !== inTheirs || base[key] !== theirs[key];
      if (!theirsChanged) continue;
      const inOurs = Object.hasOwn(ours, key);
      const oursChanged = inBase !== inOurs || base[key] !== ours[key];
      if (oursChanged && ours[key] !== theirs[key]) {
        console.error(`Conflicting version bump for key "${key}": main=${ours[key]}, pr=${theirs[key]}`);
        process.exit(1);
      }
      if (inTheirs) {
        merged[key] = theirs[key];
      } else {
        delete merged[key];
      }
    }
    fs.writeFileSync(".release-please-manifest.json", JSON.stringify(merged, null, 2) + "\n");
  '; then
    echo "::warning::Skipping $branch: overlapping version bump in .release-please-manifest.json"
    git rebase --abort
    git checkout -f "origin/$BASE_BRANCH" --detach
    continue
  fi

  git add .release-please-manifest.json
  if ! GIT_EDITOR=true git rebase --continue; then
    echo "::warning::Skipping $branch: rebase failed on a subsequent commit"
    git rebase --abort
    git checkout -f "origin/$BASE_BRANCH" --detach
    continue
  fi

  git push --force-with-lease origin "HEAD:refs/heads/$branch"
  echo "  Refreshed $branch onto $BASE_BRANCH."
  git checkout -f "origin/$BASE_BRANCH" --detach
done
