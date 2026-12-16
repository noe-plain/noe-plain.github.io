#!/usr/bin/env bash
# Produce the exact static assets for GitHub Pages. Never deploy from here.
set -euo pipefail
cd "$(dirname "$0")"
patterns=$(mktemp -d)
trap 'rm -rf -- "$patterns"' EXIT
bash fetch-reformed-patterns.sh "$patterns"
DOSSIER_REFORMED_PATTERNS_DIR="$patterns" \
DOSSIER_STUDIO_FONTS=1 \
DOSSIER_BRAND_POSITIVE_SVG="$PWD/brand/positive.svg" \
DOSSIER_BRAND_NEGATIVE_SVG="$PWD/brand/negative.svg" \
node prepare-app.mjs

cd ../../app
manifest=pdf-engine/runtime/release.sha256
rm -f -- "$manifest"
find pdf-engine/runtime -type f ! -path "$manifest" -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > "$manifest"
sha256sum --check --quiet "$manifest"
