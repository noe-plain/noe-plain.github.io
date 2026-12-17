import test from "node:test";
import assert from "node:assert/strict";
import { workspaceMode } from "./editor-shell.mjs";
test("workspace breakpoints reserve two reading columns or use two views", () => {
  assert.deepEqual([390,834,911,912,1194,1319,1320,1392,1393,1440,1727,1728].map(workspaceMode),
    ["tabs","tabs","tabs","overlay","overlay","overlay","single","single","single","single","single","wide"]);
});
