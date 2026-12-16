#!/usr/bin/env bash
# Reproduce the already tested local WASI probe without fetching any inputs.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$(cd "${1:?Usage: ZIG=/path/to/zig bash build-local.sh SOURCE_DIR OUTPUT_WASM}" && pwd)"
output="$(realpath -m "${2:?Provide an output path outside the app tree}")"
zig="$(realpath "${ZIG:?Point ZIG to the pinned prototype compiler}")"
[[ "$("$zig" version)" == 0.12.0-dev.1286+cc394431a ]]
case "$output" in
  "$(realpath "$here/../../app")"/*) echo "Build outside the application tree." >&2; exit 2 ;;
esac
cd "$src"
sha256sum -c <<'HASHES'
71776d22851f9d6d8c9015e57fae30cc798bb9aa036dc3aab7465c081d91dc3c  hyphen.c
0538eb9b2c7118de195c766449abb6b011d113ef412a5977de61c6f113f4e18b  hyphen.h
515d28c53f4adae06508c7ee0b00ffe33424df06b50f339a75f5572941926fe7  hnjalloc.c
6d2ebfc93775445ed8d4f0d672ef5b063e189925c9ae788c2270d71bcbeaccb5  hnjalloc.h
HASHES
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ZIG_GLOBAL_CACHE_DIR="$tmp/global-cache" ZIG_LOCAL_CACHE_DIR="$tmp/local-cache" "$zig" cc -target wasm32-wasi -mexec-model=reactor -Os -g0 -I . \
  "$here/dech.c" hyphen.c hnjalloc.c \
  -Wl,--strip-all \
  -Wl,--export=dech_alloc,--export=dech_free,--export=dech_close,--export=dech_open,--export=dech_breaks \
  -o "$tmp/dech.wasm"
(cd "$tmp" && printf '%s\n' '938afa3df0e745202a11828aac55ed4c9b7dc4030ce7b1c5c22d7e6efe5c8181  dech.wasm' | sha256sum -c)
cp -- "$tmp/dech.wasm" "$output"
