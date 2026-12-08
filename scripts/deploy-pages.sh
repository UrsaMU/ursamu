#!/usr/bin/env bash
# Deploy docs to ursamu.github.io (user/org site)
# Usage: ./scripts/deploy-pages.sh [commit-message]

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOCS_DIR="$REPO_ROOT/docs"
DEPLOY_REPO="git@github.com:ursamu/ursamu.github.io.git"
DEPLOY_DIR="/tmp/ursamu-pages-deploy"
MSG="${1:-Deploy docs to ursamu.github.io}"

echo "📦 Building documentation..."
cd "$DOCS_DIR"
deno task build

echo "📁 Preparing deployment..."
rm -rf "$DEPLOY_DIR"
git clone "$DEPLOY_REPO" "$DEPLOY_DIR" 2>/dev/null || {
  echo "⚠️  Repository ursamu/ursamu.github.io not found."
  echo "   Create it first on GitHub (Settings → Pages → Source: GitHub Actions)"
  exit 1
}

rsync -av --delete "$DOCS_DIR/_site/" "$DEPLOY_DIR/"

cd "$DEPLOY_DIR"
git add -A
if git diff --cached --quiet; then
  echo "✅ No changes to deploy"
  exit 0
fi

git commit -m "$MSG"
git push origin main
echo "🚀 Deployed to https://ursamu.github.io/"
