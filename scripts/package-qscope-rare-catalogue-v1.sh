#!/usr/bin/env bash
set -euo pipefail
# Snapshot the branch heads explicitly; use the conventional catalogue only
# for its grid-cell inventory, never its depths. Publish only the Rare seed.
git fetch --no-tags --depth=1 origin refs/heads/rare-rainfall-reference-v1:refs/remotes/origin/rare-rainfall-reference-v1 refs/heads/radar-ftp-feed:refs/remotes/origin/radar-ftp-feed
td="$(mktemp -d)"
trap 'rm -rf "$td"' EXIT
git show refs/remotes/origin/rare-rainfall-reference-v1:rare-rainfall.json > "$td/rare.json"
git show refs/remotes/origin/radar-ftp-feed:ifd.json > "$td/standard.json"
node scripts/verify-qscope-rare-catalogue-v1.mjs "$td/rare.json" "$td/standard.json" "$@"
install -D -m 644 "$td/rare.json" _site/data/rare-rainfall.json
