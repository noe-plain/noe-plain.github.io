(function (root) {
  "use strict";

  const maxLength = 256;
  const maxDepth = 24;
  const bounded = (value) =>
    Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER
      ? value
      : NaN;

  // Parse only arithmetic. Whitespace may separate tokens but never joins
  // digits. The form control still owns rounding, units, bounds and steps.
  function parse(source) {
    if (typeof source !== "string" || source.length > maxLength) return null;
    source = source.replace(
      /[−×÷]/g,
      (operator) => ({ "−": "-", "×": "*", "÷": "/" })[operator],
    );
    const digits = /(?:[0-9]+(?:[.,][0-9]+)?|[.,][0-9]+)/y;
    const whitespace = /\s*/y;
    let cursor = 0;

    function peek() {
      whitespace.lastIndex = cursor;
      whitespace.exec(source);
      cursor = whitespace.lastIndex;
      return source[cursor];
    }

    function factor(depth) {
      let sign = 1;
      while (peek() === "+" || peek() === "-") {
        if (source[cursor++] === "-") sign = -sign;
      }
      if (peek() === "(") {
        if (depth === maxDepth) return NaN;
        cursor++;
        const value = sum(depth + 1);
        if (peek() !== ")") return NaN;
        cursor++;
        return bounded(sign * value);
      }
      digits.lastIndex = cursor;
      const literal = digits.exec(source);
      if (!literal) return NaN;
      cursor = digits.lastIndex;
      return bounded(sign * Number(literal[0].replace(",", ".")));
    }

    function product(depth) {
      let value = factor(depth);
      while (Number.isFinite(value)) {
        const operator = peek();
        if (operator !== "*" && operator !== "/") break;
        cursor++;
        const right = factor(depth);
        if (operator === "/" && right === 0) return NaN;
        value = bounded(operator === "*" ? value * right : value / right);
      }
      return value;
    }

    function sum(depth) {
      let value = product(depth);
      while (Number.isFinite(value)) {
        const operator = peek();
        if (operator !== "+" && operator !== "-") break;
        cursor++;
        const right = product(depth);
        value = bounded(operator === "+" ? value + right : value - right);
      }
      return value;
    }

    const value = sum(0);
    return Number.isFinite(value) && peek() === undefined ? value || 0 : null;
  }

  const api = Object.freeze({ parse });
  if (typeof module !== "undefined") module.exports = api;
  root.MKWNumericExpression = api;
})(globalThis);
