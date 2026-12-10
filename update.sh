#!/bin/bash
set -e

REPO_URL="${2:-https://github.com/abdelbar472/bookie.git}"
BRANCH="${3:-main}"

if [ -z "$1" ]; then
  echo "Error: Please provide a commit message."
  echo "Usage: ./git_push.sh \"commit message\" [repo_url] [branch]"
  exit 1
fi

# Prevent running while an earlier rebase is still paused
if [ -d ".git/rebase-merge" ] || [ -d ".git/rebase-apply" ]; then
  echo "Error: A rebase is already in progress."
  echo "Resolve conflicts and run 'git rebase --continue', or cancel with 'git rebase --abort'."
  exit 1
fi

# Initialize repo if needed
if [ ! -d ".git" ]; then
  echo "Initializing Git repository..."
  git init
  git branch -M "$BRANCH"
fi

# Ensure origin remote exists
if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "$REPO_URL"
fi

# Stage and commit local changes if anything changed
git add -A
if ! git diff --cached --quiet; then
  git commit -m "$1"
else
  echo "No new changes to commit."
fi

# Pull remote changes (from online agent) and replay local commits on top
if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  echo "Syncing with origin/$BRANCH..."
  if ! git pull --rebase --autostash origin "$BRANCH"; then
    echo ""
    echo "Conflict detected during rebase!"
    echo "1. Fix conflicted files, then run: git add -A && git rebase --continue && git push -u origin $BRANCH"
    echo "2. Or cancel the rebase with:  git rebase --abort"
    exit 1
  fi
fi

# Push to remote
git push -u origin "$BRANCH"
echo "Pushed successfully to origin/$BRANCH."