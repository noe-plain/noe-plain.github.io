const { test } = require("node:test");
const assert = require("node:assert/strict");
const lib = import("../../daten-trennen/mapping.mjs");
const legacyList = entries => ({
  format: "MKW-Privat-1",
  id: "9fb63008-e497-4190-b59d-840ebbf65a11",
  created: 1,
  entries,
});

const privateList = ({id, entries}) => ({format: "MKW-Privat-2", id, created: 1, entries});
const suffix = id => id.replaceAll("-", "").toUpperCase();

test("Excel: identify by exact code even after deletion, duplication and sorting", async () => {
  const { separate, restore } = await lib;
  const rows = [["Name", "Firma"], ["Anna", "Orchester AG"], ["Tom", "Trio AG"], ["Petra", "Trio AG"]];
  const { output, entries, id } = separate(rows, ["PERSON", "FIRMA"], true, new Map());
  assert.deepEqual(output[0], rows[0]);
  assert.equal(output[2][1], output[3][1]);
  const list = privateList({id, entries});
  const result = restore([output[3], output[1], output[3]], list);
  assert.deepEqual(result.output, [rows[3], rows[1], rows[3]]);
  assert.deepEqual(result.unused, [`[PERSON_002_${suffix(id)}]`]);
  assert.deepEqual(restore([["Keine Auswahl"]], list).output, [["Keine Auswahl"]]);
});

test("Unknown, modified and missing codes never manufacture people", async () => {
  const { restore } = await lib;
  const reply = "Hallo [PERSON_099], [person_001] und [PERSON_001].";
  const result = restore([[reply]], legacyList([["[PERSON_001]", "Béa $&"]]), {allowLegacy:true});
  assert.equal(result.output[0][0], "Hallo [PERSON_099], [person_001] und Béa $&.");
  assert.deepEqual(result.unknown, ["[PERSON_099]", "[person_001]"]);
  assert.equal(result.hits, 1);
});

test("Free text: choose longest literal match, restore all occurrences", async () => {
  const { suggestions, separate, restore } = await lib;
  const rows = [["Frau Anna Keller, Anna Keller. Kontakt anna@example.org"]];
  const terms = suggestions(rows[0][0]);
  terms.set("Anna", "PERSON");
  const { output, entries, id } = separate(rows, [], false, terms);
  assert.equal(output[0][0], `Frau [PERSON_001_${suffix(id)}], [PERSON_001_${suffix(id)}]. Kontakt [EMAIL_001_${suffix(id)}]`);
  assert.deepEqual(restore(output, privateList({id, entries})).output, rows);
});

test("Protect against mismatched imported lists and existing codes", async () => {
  const { separate, validate } = await lib;
  const entry = ["[PERSON_001]", "Muster"];
  assert.throws(() => validate(legacyList([entry,entry])));
  assert.throws(() => validate(legacyList([["[PERSON_003]", "[PERSON_001]"]])));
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

test("Two independent new lists cannot restore each other's tokens or mixed replies", async () => {
  const { separate, restore, validate } = await lib;
  const a = separate([["Test Nord"]], ["PERSON"], false, new Map());
  const b = separate([["Test Süd"]], ["PERSON"], false, new Map());
  assert.notEqual(a.entries[0][0], b.entries[0][0]);
  assert.equal(restore(a.output, privateList(a)).output[0][0], "Test Nord");
  assert.throws(() => restore(a.output, privateList(b)), /Liste/);
  assert.throws(() => restore([[a.entries[0][0], b.entries[0][0]]], privateList(a)), /Liste/);
  assert.throws(() => restore([["[PERSON_001]"]], privateList(a)), /Liste/);
  assert.throws(() => validate({...privateList(a), id:b.id}));
  assert.throws(() => separate(a.output, ["PERSON"], false, new Map()), /Platzhalter/);
  const unknown = `[PERSON_099_${suffix(a.id)}]`;
  assert.deepEqual(restore([[unknown]], privateList(a)).unknown, [unknown]);
  const text = a.entries[0][0].toLowerCase();
  assert.deepEqual(restore([[text]], privateList(a)).unknown, [text]);
});

test("Legacy lists require confirmation and never restore namespaced replies", async () => {
  const { separate, restore } = await lib;
  const old = legacyList([["[PERSON_001]", "Alt"]]);
  assert.throws(() => restore([["[PERSON_001]"]], old), /bestätigt/);
  assert.equal(restore([["[PERSON_001]"]], old, {allowLegacy:true}).output[0][0], "Alt");
  const modern = separate([["Neu"]], ["PERSON"], false, new Map());
  assert.throws(() => restore(modern.output, old, {allowLegacy:true}), /Liste/);
});

test("CSV dialect and quoted record breaks retain exact cell values", async () => {
  const { parseTable, asText, detectCsvDelimiter } = await lib;
  const comma = '\uFEFF"Name; intern",Notiz\r\nAnna,"Zeile 1\r\nZeile 2, ""Zitat"""\r\nBerta,""\r\n';
  const expected = [["Name; intern","Notiz"],["Anna",'Zeile 1\r\nZeile 2, "Zitat"'],["Berta",""]];
  assert.deepEqual(parseTable(comma, ","), expected);
  assert.equal(detectCsvDelimiter(comma), ",");
  assert.equal(detectCsvDelimiter('"Name, intern";Notiz\r\nAnna;Text'), ";");
  assert.equal(detectCsvDelimiter('"Name\n; intern",Notiz\r\nAnna,Text'), ",");
  assert.deepEqual(parseTable('A;B\rC;D\r', ";"), [["A","B"],["C","D"]]);
  assert.deepEqual(parseTable(asText([...expected,[""]], true)), [...expected,[""]]);
  assert.deepEqual(parseTable('a\n""'), [["a"],[""]]);
});
