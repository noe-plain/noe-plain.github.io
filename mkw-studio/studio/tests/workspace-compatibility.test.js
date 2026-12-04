const assert = require("node:assert/strict");
const test = require("node:test");
const { reason, minWidth, minHeight } = require("../static/workspace-compatibility.js");
const chrome = "Mozilla/5.0 AppleWebKit/537.36 Chrome/147.0.0.0 Safari/537.36";
const firefox = "Mozilla/5.0 Gecko/20100101 Firefox/151.0";
const safari = "Mozilla/5.0 AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15";
const check = (userAgent, overrides = {}) => reason({
  userAgent, essentials: true, width: 1200, height: 700, ...overrides,
});

test("only Chromium and Firefox family tokens or honest Chromium brands pass", () => {
  assert.equal(check(chrome), null);
  assert.equal(check(firefox), null);
  assert.equal(check(safari), "browser");
  assert.equal(check("Unknown"), "browser");
  assert.equal(check("Mozilla/5.0 CriOS/147.0 Mobile/15E148 Safari/604.1"), null);
  assert.equal(check("Mozilla/5.0 FxiOS/151.0 Mobile/15E148 Safari/604.1"), null);
  assert.equal(check("Unknown", { brandNames: ["Chromium"] }), null);
  assert.equal(check(chrome, { essentials: false }), "browser");
  assert.equal(check(safari, { width: 390, height: 450 }), "browser");
});

test("viewport notice uses both layout dimensions, not device identity", () => {
  assert.equal(check(chrome, { width: minWidth, height: minHeight }), null);
  assert.equal(check(chrome, { width: minWidth - 1 }), "size");
  assert.equal(check(firefox, { height: minHeight - 1 }), "size");
});
