#!/usr/bin/env bash
# Runs the bot once and saves what was posted. Used by .github/workflows/post.yml (GitHub's machines, not a PC).
export GITHUB_SHA=$(git rev-parse HEAD)   # media links point at the main commit we checked out
python bot/post.py "$MODE"; result=$?

# always save, also when the bot stopped halfway: what was published must never be published again
git add posts.json stats.json 2>/dev/null || git add posts.json
if ! git diff --cached --quiet; then
  git config user.name "marti-social-bot"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git commit -m "Bot: update post status"
  # another push may land at the same moment (a content update or the other bot): retry instead of failing
  saved=no
  for i in 1 2 3 4 5; do
    if git pull --rebase && git push; then saved=yes; break; fi
    git rebase --abort 2>/dev/null || true
    sleep $((i * 7))
  done
  if [ $saved = no ]; then echo "Could not save after 5 tries"; exit 1; fi
fi
exit $result
