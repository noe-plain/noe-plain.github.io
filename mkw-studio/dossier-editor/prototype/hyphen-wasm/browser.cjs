const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const [dicFile, expectedFile] = process.argv.slice(2);
  const [dic, wasm, loader, expected] = await Promise.all([
    readFile(dicFile), readFile(process.env.DECH_WASM || join(__dirname, "dech.wasm")),
    readFile(join(__dirname, "probe-loader.mjs"), "utf8"),
    readFile(expectedFile, "utf8").then(JSON.parse),
  ]);
assert.equal(createHash("sha256").update(dic).digest("hex"),
  "825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443", "exact dictionary");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const page = await browser.newPage();
    const remote = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      const local = {
        "https://proof.test/": ["text/html", "<title>Swiss hyphenation proof</title>"],
        "https://proof.test/probe-loader.mjs": ["text/javascript", loader],
        "https://proof.test/dict": ["application/octet-stream", dic],
        "https://proof.test/tool.wasm": ["application/wasm", wasm],
      }[url];
      if (!local) { remote.push(url); return route.abort(); }
      return route.fulfill({ contentType: local[0], body: local[1] });
    });
    await page.goto("https://proof.test/");
    const result = await page.evaluate(async (words) => {
      const { openProbe } = await import("/probe-loader.mjs");
      const binary = (path) => fetch(path).then((r) => r.arrayBuffer());
      const [wasm, dic] = await Promise.all([binary("/tool.wasm"), binary("/dict")]);
      const probe = await openProbe(wasm, new Uint8Array(dic));
      const found = Object.fromEntries(words.map((word) => [word, probe.positions(word)]));
      const tight = probe.positions("Musikvermittlung", { left: 6, right: 6 });
      const excluded = probe.positions("html.example.org");
      probe.close();
      return { found, tight, excluded };
    }, Object.keys(expected));
    assert.deepEqual(result.found, expected);
    assert.deepEqual(result.tight, [8]);
    assert.deepEqual(result.excluded, []);
    assert.deepEqual(remote, []);
    console.log("Chromium: libhyphen WASM, pinned de-CH, native parity, limits and offline proof.");
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
