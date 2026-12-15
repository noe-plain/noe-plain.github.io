# Local proof: Swiss German discretionary breaks in WebAssembly

This is an isolated prototype, not a Dossier Editor runtime component.
It requires the upstream dictionary as a local input. No WASM, dictionaries,
licensed brand assets or third-party source are stored here.

- [Libhyphen source](https://github.com/hunspell/hyphen/tree/c281a3334362f78a1a6a85561807a63856afa1ae)
  is pinned by commit and hashes in build.sh. The upstream COPYING offers
  GPL-2.0+, LGPL-2.1+ or MPL-1.1+; the source files carry their own notices.
  Original data loader and five exported C bridge functions, WASI reactor
  without file/directory handles. No spell checking, only inferred breaks.
- [Pinned LibreOffice dictionaries](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/de):
  hyph_de_CH.dic, ISO-8859-1, dated 2017-01-12, new spelling per reform of
  2006, SHA-256 825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443.
  Read README_hyph_de.txt: LGPL-2+ OpenOffice adaptation; original TeX
  patterns LPPL. Preserve both provenance layers and relevant notices.
  This proof does not establish that an app distribution meets those terms.
- Reproducer target uses Zig Linux x64 build 0.12.0-dev.1286+cc394431a.
  The local proof retrieved @oven/zig-linux-x64@0.12.0-dev.1286 via npm pack
  without lifecycle scripts. Package registry integrity is
  sha512-8vT8FO4smHeurOHFdJ7zyUvOifxkTtii2Y7+lEkkSKBEHozsHUKSnElSV8q7hNl3pH5Rl4u/rw9eWsF+ejGNLg==.
  This pin records the prototype environment, not a production toolchain
  recommendation. Prefer an audited official stable compiler before release.

From this directory, with a compatible local executable and a separately
retrieved pinned dictionary:

    ZIG=/path/to/zig bash build.sh /tmp/dech-build
    DECH_WASM=/tmp/dech-build/dech.wasm node reference.mjs /path/to/hyph_de_CH.dic swiss-positions.json
    DECH_WASM=/tmp/dech-build/dech.wasm NODE_PATH=/path/to/playwright-modules BROWSER_PATH=/path/to/chromium node browser.cjs /path/to/hyph_de_CH.dic swiss-positions.json

The fixture is derived from a system-native libhyphen run; the browser test
compares all seven words, extra letter limits, and no breaks in a URL.
Chromium uses intercepted local byte responses only, not a CDN or remote service.
Marking only the discretionary break points does not rewrite the original words.
Unsupported ISO-8859-1 letters and alternate-spelling rules are left unchanged.
The browser probe doesn't yet perform document shaping, links, mixed rich-text
runs, manual overrides or limits on consecutive lines ending in a hyphen.
