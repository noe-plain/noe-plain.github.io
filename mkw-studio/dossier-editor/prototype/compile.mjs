import { readFileSync, writeFileSync } from "node:fs";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import { performance } from "node:perf_hooks";
const mainFileContent = readFileSync(new URL("./fixture.typ", import.meta.url), "utf8");
const compiler = NodeCompiler.create({ workspace: process.cwd() });
const start = performance.now();
const pdf = compiler.pdf({ mainFileContent });
writeFileSync("fixture.pdf", pdf);
console.log(JSON.stringify({ bytes: pdf.length, compileMs: Math.round(performance.now() - start) }));
