const assert = require("node:assert/strict");
const test = require("node:test");
const { parse } = require("../static/numeric-expression.js");

test("size and position formulas respect precedence and left associativity", () => {
  for (const [formula, result] of [
    ["1200 / 3", 400],
    ["1200 ÷ 3", 400],
    ["−(30 − 2 × 7)", -16],
    ["1080+2*12", 1104],
    ["(1080 + 2) * 12", 12984],
    ["60 / 3 / 2", 10],
    ["10 - 3 - 2", 5],
    ["-120 + 20", -100],
    ["2 * -(3 - 7)", 8],
    ["1 - -2", 3],
    [" -0 ", 0],
  ]) {
    assert.equal(parse(formula), result, formula);
  }
});

test("formula literals accept a decimal point or decimal comma", () => {
  assert.equal(parse("1,5 * 2.5"), 3.75);
  assert.equal(parse("  ,5\t+\n.5  "), 1);
  assert.equal(parse("12"), 12);
  assert.equal(parse("1 200 + 2"), null, "spaces do not concatenate digits");
});

test("invalid or unbounded formulas do not produce a result", () => {
  for (const formula of [
    "",
    " ",
    "12+",
    "12.",
    "2**3",
    "2 // 1",
    "(3+2",
    "3+2)",
    "( )",
    "4(2)",
    "10px + 2",
    "1,2.3",
    "1e3",
    "alert(1)",
    "1/0",
    "1 / (2-2)",
    "0 / 0",
    "9007199254740991 * 2",
    "(".repeat(25) + "1" + ")".repeat(25),
    " ".repeat(257),
  ]) {
    assert.equal(parse(formula), null, formula);
  }
  assert.equal(parse(null), null);
  assert.equal(parse(12), null);
});
