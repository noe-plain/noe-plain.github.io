import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { openProbe } from "./probe-loader.mjs";

const [dictionaryPath, referencePath] = process.argv.slice(2);
const wasm = await readFile(process.env.DECH_WASM || new URL("dech.wasm", import.meta.url));
const dictionary = await readFile(dictionaryPath);
assert.equal(createHash("sha256").update(dictionary).digest("hex"),
  "825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443", "exact dictionary");
const expected = JSON.parse(await readFile(referencePath, "utf8"));
const engine = await openProbe(wasm, dictionary);
const found = Object.fromEntries(Object.keys(expected).map((word) => [word, engine.positions(word)]));
assert.deepEqual(found, expected);
for (const word of ["CHF", "example.org", "é".repeat(161), "CH-Text", ""]) assert.deepEqual(engine.positions(word), [], word);
engine.close();
if (process.env.DECH_JSON) console.log(JSON.stringify(found));
else console.log("WASM reference positions match on " + Object.keys(expected).length + " Swiss words.");
