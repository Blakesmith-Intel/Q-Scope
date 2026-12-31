#!/usr/bin/env bash
set -euo pipefail
# Snapshot the branch heads explicitly; use the conventional catalogue only
# for its grid-cell inventory, never its depths. Publish only the Rare seed.
git fetch --no-tags --depth=1 origin refs/heads/rare-rainfall-reference-v1:refs/remotes/origin/rare-rainfall-reference-v1 refs/heads/radar-ftp-feed:refs/remotes/origin/radar-ftp-feed
td="$(mktemp -d)"
trap 'rm -rf "$td"' EXIT
git show refs/remotes/origin/rare-rainfall-reference-v1:rare-rainfall.json > "$td/rare.json"
git show refs/remotes/origin/radar-ftp-feed:ifd.json > "$td/standard.json"
if ! node scripts/verify-qscope-rare-catalogue-v1.mjs "$td/rare.json" "$td/standard.json" "$@"; then
  # The retired conventional lookup inventory may gain an unverified cell
  # independently of a release. Never ship it or invent its Rare counterpart.
  # Reuse the exact paired, accepted 30 December seed and re-run EVERY check;
  # the application's independent live Rare feed continues unchanged.
  echo "::warning::Current moving inventory is not a verified pair; using the accepted 30 December Rare seed."
  rare_sha=d5bfbbbcd5912144b58dd78b907a202c0896e815
  inventory_sha=62ce4bdf5aaac0ad65ebf0e5772f9d78d4751060
  git fetch --no-tags --depth=1 origin "$rare_sha" "$inventory_sha"
  git show "$rare_sha:rare-rainfall.json" > "$td/rare.json"
  git show "$inventory_sha:ifd.json" > "$td/standard.json"
  node scripts/verify-qscope-rare-catalogue-v1.mjs "$td/rare.json" "$td/standard.json" "$@"
fi
install -D -m 644 "$td/rare.json" _site/data/rare-rainfall.json
