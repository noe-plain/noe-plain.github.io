#!/usr/bin/env bash
# Fetch the unmodified MIT pattern data and notice for an offline-capable build.
set -euo pipefail
dest="${1:?Specify an output directory}"
mkdir -p -- "$dest"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
hosts=(
  'https://mirrors.ibiblio.org/pub/mirrors/CTAN/language/hyphenation/dehyph-exptl'
  'https://mirror.metanet.ch/tex-archive/language/hyphenation/dehyph-exptl'
  'https://mirrors.ctan.org/language/hyphenation/dehyph-exptl'
)
fetch() {
  local file=$1 digest=$2 host
  for host in "${hosts[@]}"; do
    if curl -fLsS --proto '=https' --proto-redir '=https' --connect-timeout 5 --max-time 15 --max-filesize 1000000 \
      "$host/$file" -o "$scratch/$file" && printf '%s  %s\n' "$digest" "$scratch/$file" | sha256sum -c -; then
      return
    fi
  done
  echo "Could not verify CTAN attachment: $file" >&2
  return 1
}
fetch dehyphn-x-2024-02-28.pat e6cdda0e47efa1daf1673ed4737e75c826f6c0c2a074f021a28c2fb076ad64d6
fetch LICENSE.data f545c5ff406ae0c3013eae9916f47d44ebeccb40f8e44b631db78b769953abb4
cp -- "$scratch/dehyphn-x-2024-02-28.pat" "$scratch/LICENSE.data" "$dest/"
