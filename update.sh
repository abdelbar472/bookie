#!/bin/bash
set -e

if [ -z "$1" ]; then
  echo "Error: Please provide a commit message."
  exit 1
fi

git add .

# Only commit if there are staged changes
if git diff --cached --quiet; then
  echo "Nothing to commit."
  exit 0
fi

git commit -m "$1"
git pull --rebase origin main
git push -u origin main