#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(realpath -m "${1:?Usage: build.sh /path/to/local-build-dir}")"
zig="$(realpath "${ZIG:?Point ZIG to Zig 0.12.0-dev.1286+cc394431a}")"
[[ "$("$zig" version)" == 0.12.0-dev.1286+cc394431a ]]
rev=c281a3334362f78a1a6a85561807a63856afa1ae
mkdir -p "$out/source"
cd "$out/source"
for file in hyphen.c hyphen.h hnjalloc.c hnjalloc.h; do
  curl -fLsS --max-time 30 "https://raw.githubusercontent.com/hunspell/hyphen/$rev/$file" -o "$file"
done
sha256sum -c <<'HASHES'
71776d22851f9d6d8c9015e57fae30cc798bb9aa036dc3aab7465c081d91dc3c  hyphen.c
0538eb9b2c7118de195c766449abb6b011d113ef412a5977de61c6f113f4e18b  hyphen.h
515d28c53f4adae06508c7ee0b00ffe33424df06b50f339a75f5572941926fe7  hnjalloc.c
6d2ebfc93775445ed8d4f0d672ef5b063e189925c9ae788c2270d71bcbeaccb5  hnjalloc.h
HASHES
# Optional build only. Do not copy this output into the deployed app without
# separate upstream notices, source/relinking provisions and dictionary checks.
"$zig" cc -target wasm32-wasi -mexec-model=reactor -Os -g0 -I . \
  "$here/dech.c" hyphen.c hnjalloc.c \
  -Wl,--strip-all \
  -Wl,--export=dech_alloc,--export=dech_free,--export=dech_close,--export=dech_open,--export=dech_breaks \
  -o "$out/dech.wasm"
