import { test } from "node:test";
import assert from "node:assert/strict";
import {
  budgetSummary,
  parseBudgetPaste,
  parseCHF,
  formatCHF,
  printableBudget,
  emptyFinance,
} from "./dossier-budget.mjs";
import { readBlock } from "./dossier-model.mjs";

test("Swiss amounts are canonical integer Rappen; no rounding or guessed grouping", () => {
  for (const [input, cents] of [
    ["", null],
    ["0", 0],
    ["CHF 1’250.50", 125050],
    ["1 250,5", 125050],
    ["12.90 CHF", 1290],
    ["1’012.–", 101200],
    ["0.01", 1],
  ])
    assert.equal(parseCHF(input), cents);
  for (const value of [
    "-1",
    "1e3",
    "1,234",
    "1_234",
    "CHF",
    "1000000000",
    "12.3.4",
    "2’1",
    "2.999.00",
  ])
    assert.throws(() => parseCHF(value));
  assert.equal(formatCHF(123456), "CHF 1’234.56");
});

test("finance totals are derived, never editable or imported from document JSON", () => {
  const finance = {
    income: [{ label: "Tickets", cents: 70050 }],
    expenses: [
      { label: "Saal", cents: 100000 },
      { label: "Musik", cents: 50025 },
    ],
    requested: 60000,
  };
  assert.deepEqual(budgetSummary(finance), {
    income: 70050,
    expenses: 150025,
    needed: 79975,
    requested: 60000,
    incomplete: false,
  });
  assert.equal(printableBudget(finance).financialNeed, "CHF 799.75");
  const budget = readBlock({
    id: "budget",
    type: "budget",
    finance: { ...finance, needed: 0 },
  });
  assert.deepEqual(budget.finance, finance);
  assert.throws(() =>
    readBlock({
      id: "budget",
      type: "budget",
      finance: { ...finance, requested: 3.14 },
    }),
  );
  assert.throws(() =>
    readBlock({ id: "budget", type: "budget", finance, rows: [["Alt", "12"]] }),
  );
  assert.deepEqual(
    readBlock({ id: "old", type: "budget", rows: [["Alt", "12"]] }).rows,
    [["Alt", "12"]],
  );
  assert.equal(printableBudget(emptyFinance()), null);
  assert.throws(
    () =>
      printableBudget({
        ...finance,
        expenses: [{ label: "Saal", cents: null }],
      }),
    /fehlenden/,
  );
});

test("simple two-column Excel paste is validated all at once", () => {
  assert.deepEqual(
    parseBudgetPaste(
      "Position\tBetrag CHF\r\nDruck\tCHF 1’250.50\r\nSaal\t999,9",
    ),
    [
      { label: "Druck", cents: 125050 },
      { label: "Saal", cents: 99990 },
    ],
  );
  assert.throws(() => parseBudgetPaste("A\t1\nB\tnicht erfasst"), /Zeile 2/);
  assert.throws(() => parseBudgetPaste("A\t1\t2"), /zwei Spalten/);
});

test("custom shared budget headers persist, fall back and print without changing CHF totals", () => {
  const finance = { ...emptyFinance(), expenses: [{ label: "Saal", cents: 22050 }] };
  const block = readBlock({ id:"budget", type:"budget", finance });
  assert.equal(block.finance.headers, undefined);
  assert.deepEqual(printableBudget(block.finance).headers, ["Position","Betrag CHF"]);
  const custom = readBlock({ id:"budget", type:"budget", finance: { ...finance, headers: ["  Posten  ","  "] } });
  assert.deepEqual(custom.finance.headers, ["Posten","Betrag CHF"]);
  assert.deepEqual(printableBudget(custom.finance).headers, custom.finance.headers);
  assert.equal(printableBudget(custom.finance).expenseTotal, "CHF 220.50");
  assert.throws(()=>readBlock({ id:"budget", type:"budget", finance:{ ...finance, headers:["A"] }}), /Spaltentitel/);
  assert.throws(()=>readBlock({ id:"budget", type:"budget", finance:{ ...finance, headers:["A".repeat(81),"CHF"] }}), /Spaltentitel/);
  assert.deepEqual(parseBudgetPaste("Posten\tIn Franken\nTransport\t10",["Posten","In Franken"]), [{label:"Transport",cents:1000}]);
  assert.deepEqual(parseBudgetPaste("Transport\t10",["Transport","10"]), [{label:"Transport",cents:1000}]);
});
