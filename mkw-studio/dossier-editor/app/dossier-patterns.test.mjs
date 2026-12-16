import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { prepareHyphenationPatterns } from "./dossier-patterns.mjs";
const wrap = (patterns) => "\\patterns{% Zahlgrenzen\n" + patterns + "\n} \n\\endinput";
test("patterns honour priorities, edges, minimum pieces and authored punctuation", () => {
  const rules = prepareHyphenationPatterns(wrap(".ka3m ma3r a4r"));
  assert.deepEqual(rules.positions("Kamarot"), [2]);
  assert.deepEqual(rules.positions("Kamarot",{left:3}), []);
  assert.deepEqual(rules.positions("Xkamarot"), []);
  assert.deepEqual(rules.positions("Ka-marot"), []);
  assert.throws(() => prepareHyphenationPatterns(wrap("k3am \\special")), /Unzulässiges Zeichen/);
});
const directory = process.env.DOSSIER_REFORMED_PATTERNS_DIR;
test("real 2006-reformed patterns preserve characteristic Swiss compounds", {skip:!directory}, async () => {
  const rules=prepareHyphenationPatterns(await readFile(join(directory,"dehyphn-x-2024-02-28.pat"),"utf8"));
  const breaks = word => [...word].map((s,i) => (rules.positions(word,{left:3,right:3}).includes(i) ? "-" : "") + s).join("");
  for (const [word, expected] of [
    ["Schifffahrt","Schiff-fahrt"],
    ["Aussenraum","Aus-sen-raum"],
    ["Fussbodenheizung","Fuss-bo-den-hei-zung"],
    ["Massnahmenpaket","Mass-nah-men-pa-ket"],
    ["Konzertveranstaltung","Kon-zert-ver-an-stal-tung"],
  ]) assert.equal(breaks(word),expected);
});
