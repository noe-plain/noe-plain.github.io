const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const html = fs.readFileSync(require.resolve("../hilfe/index.html"), "utf8"),
  source = fs.readFileSync(require.resolve("../static/carousel.js"), "utf8");
test("Wiki lists every implemented tool key exactly once, so a future tool cannot silently go undocumented", () => {
  const literal = source.match(/const carouselToolKeys = (\{[\s\S]*?\});/)[1],
    map = vm.runInNewContext("(" + literal + ")"),
    keys = [...html.matchAll(/data-tool-key="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys.sort(), Object.keys(map).sort());
});

test("Wiki lists 39 actions, not general keyboard navigation", () => {
  const entries = [...html.matchAll(/class="shortcut-entry"/g)];
  assert.equal(entries.length, 39);
  assert(!html.includes("Nächstes / vorheriges Bedienelement"));
  assert(!html.includes("Vorherigen / nächsten Eintrag wählen"));
  assert.match(html, /Projekt speichern/);
  assert.match(html, /Bildkommentar speichern/);
});
