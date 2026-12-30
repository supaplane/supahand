#!/usr/bin/env bash
# Maintainer fallback when the organisation restricts Actions from creating PRs.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:---dry-run}" in
  --dry-run) dry_run=true ;;
  --open) dry_run=false ;;
  *) echo 'Usage: scripts/release-pr.sh [--dry-run|--open]' >&2; exit 2 ;;
esac

repo=supaplane/supahand
current="$(gh api -H 'Accept: application/vnd.github.raw+json' "repos/$repo/contents/version.txt?ref=main")"
version="$(node scripts/calver.mjs "$current")"
if [[ -z "$version" ]]; then
  echo "Already released or pending publication for $current. Try again after midnight UTC."
  exit 0
fi

# Keep credentials off the command line and out of the working tree.
gh auth token --hostname github.com | npx --yes --ignore-scripts --package=release-please@17.13.1 \
  release-please release-pr --token=/dev/stdin --repo-url="$repo" --target-branch=main \
  --release-type=simple --release-as="$version" --dry-run="$dry_run"
