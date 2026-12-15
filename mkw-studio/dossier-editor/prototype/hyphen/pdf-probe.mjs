import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";

const dictionary = JSON.parse(readFileSync(process.argv[2], "utf8"));
const soft = "\u00ad",
  nbsp = "\u00a0",
  hardHyphen = "\u2011";
const insert = (word, positions) =>
  Array.from(word)
    .map((letter, i) => (positions.includes(i) ? soft : "") + letter)
    .join("");
const quote = (value) => JSON.stringify(value);
const limited = (
  word,
  positions = dictionary[word],
  cut = positions.at(-1),
) => {
  assert.ok(positions.includes(cut));
  return {
    word,
    start: word.slice(0, cut),
    suffix: word.slice(cut),
    marked: insert(word, positions),
  };
};
const cases = [
  limited("Schifffahrt"),
  limited("Auswertungsgespräch"),
  limited("Strassenmusik"),
  limited("Musikvermittlung", [8]),
];
const reference = [
  '#set page(paper: "a4", margin: 20mm)',
  '#set text(size: 16pt, lang: "de", region: "CH", hyphenate: false)',
  '#set par(linebreaks: "optimized")',
];
for (const c of cases)
  reference.push(
    `#context { let width = measure(text(${quote(c.start + "-")})).width + 0.2pt; block(width: width)[#text(${quote(c.marked)})] }`,
    "#pagebreak()",
  );
reference.push(
  `#text(${quote(insert("Schifffahrt", []))})`,
  "#linebreak()",
  `#text(${quote("CHF" + nbsp + "1’250")})`,
  "#linebreak()",
  `#text(${quote("MKW" + hardHyphen + "Konzert")})`,
);
const source = reference.join("\n");
const compiler = NodeCompiler.create({ workspace: process.cwd() });
const pdf = compiler.pdf({ mainFileContent: source });
writeFileSync("hyphen-probe.pdf", pdf);
const extracted = execFileSync(
  "pdftotext",
  ["-layout", "hyphen-probe.pdf", "-"],
  { encoding: "utf8" },
);
const pages = extracted.trimEnd().split("\f");
for (const [i, c] of cases.entries()) {
  const lines = pages[i]
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  assert.match(lines[0], /(?:-|–|‐|\u00ad)$/u, c.word + ": discretionary dash");
  assert.deepEqual(
    lines.map((line) => line.replaceAll(soft, "").replace(/[-–‐]$/u, "")),
    [c.start, c.suffix],
    c.word,
  );
}
assert.match(pages.at(-1), /Schifffahrt/);
assert.match(pages.at(-1), /CHF\s+1’250/);
assert.match(pages.at(-1), /MKW[‑-]Konzert/);
console.log("3 dictionary splits and 1 explicit exception verified in the PDF");
