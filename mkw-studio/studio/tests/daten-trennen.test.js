const { test } = require("node:test");
const assert = require("node:assert/strict");
const lib = import("../../daten-trennen/mapping.mjs");
const privateList = entries => ({
  format: "MKW-Privat-1",
  id: "9fb63008-e497-4190-b59d-840ebbf65a11",
  created: 1,
  entries,
});

test("Excel: identify by exact code even after deletion, duplication and sorting", async () => {
  const { separate, restore } = await lib;
  const rows = [["Name", "Firma"], ["Anna", "Orchester AG"], ["Tom", "Trio AG"], ["Petra", "Trio AG"]];
  const { output, entries } = separate(rows, ["PERSON", "FIRMA"], true, []);
  assert.deepEqual(output[0], rows[0]);
  assert.equal(output[2][1], output[3][1]);
  const list = privateList(entries);
  const result = restore([output[3], output[1], output[3]], list);
  assert.deepEqual(result.output, [rows[3], rows[1], rows[3]]);
  assert.deepEqual(result.unused, ["[PERSON_002]"]);
  assert.deepEqual(restore([["Keine Auswahl"]], list).output, [["Keine Auswahl"]]);
});

test("Unknown, modified and missing codes never manufacture people", async () => {
  const { restore } = await lib;
  const reply = "Hallo [PERSON_099], [person_001] und [PERSON_001].";
  const result = restore([[reply]], privateList([["[PERSON_001]", "Béa $&"]]));
  assert.equal(result.output[0][0], "Hallo [PERSON_099], [person_001] und Béa $&.");
  assert.deepEqual(result.unknown, ["[PERSON_099]", "[person_001]"]);
  assert.equal(result.hits, 1);
});

test("Free text: choose longest literal match, restore all occurrences", async () => {
  const { suggestions, separate, restore } = await lib;
  const rows = [["Frau Anna Keller, Anna Keller. Kontakt anna@example.org"]];
  const terms = suggestions(rows[0][0]);
  terms.set("Anna", "PERSON");
  const { output, entries } = separate(rows, [], false, terms);
  assert.equal(output[0][0], "Frau [PERSON_001], [PERSON_001]. Kontakt [EMAIL_001]");
  assert.deepEqual(restore(output, privateList(entries)).output, rows);
});

test("Protect against mismatched imported lists and existing codes", async () => {
  const { separate, validate } = await lib;
  const entry = ["[PERSON_001]", "Muster"];
  assert.throws(() => validate(privateList([entry,entry])));
  assert.throws(() => validate(privateList([["[PERSON_003]", "[PERSON_001]"]])));
  assert.throws(() => separate([["[PERSON_001]"]], ["PERSON"], false, []));
  assert.throws(() => separate([["Muster"]], [], false, []));
});

test("Spreadsheet paste preserves quotes, empty cells, newlines and literal markup", async () => {
  const { parseTable, asText } = await lib;
  const rows = [["<b>Test</b>", "", "A\tB"], ['Text "A"\nText B', "007", ""]];
  assert.deepEqual(parseTable(asText(rows, true)), rows);
  assert.deepEqual(parseTable('X;"a;b"', ";"), [["X", "a;b"]]);
  assert.throws(() => parseTable('a\t"invalid'));
});
