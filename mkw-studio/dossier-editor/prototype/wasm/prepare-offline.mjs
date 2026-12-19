import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

export async function prepareOffline(app, swissLocal, brandLocal, reformLocal) {
  const entry = (name) => new URL(name, app);
  const source = await readFile(entry("offline-runtime.template.js"), "utf8");
  // A single entry point avoids a request waterfall through the editor modules.
  const tag = bytes => "?v=" + createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const worker = "pdf-engine/runtime/worker.mjs";
  const pdfTag = tag(await readFile(entry(worker)));
  const compiled = await build({
    absWorkingDir: fileURLToPath(app),
    stdin: { contents: 'import "../../studio/static/ui-colour-model.js"; import "./editor.mjs";', resolveDir: fileURLToPath(app) },
    define: { __PDF_REV__: JSON.stringify(pdfTag) },
    bundle: true, format: "esm", target: "es2022", minify: true, write: false,
  });
  const script = compiled.outputFiles[0].contents;
  await writeFile(entry("editor.bundle.mjs"), script);
  const cssName = "editor.css" + tag(await readFile(entry("editor.css")));
  const jsName = "editor.bundle.mjs" + tag(script);
  const html = await readFile(entry("index.html"), "utf8");
  await writeFile(entry("index.html"), html
    .replace(/href="editor\.css[^"]*"/, 'href="' + cssName + '"')
    .replace(/src="editor\.bundle\.mjs[^"]*"/, 'src="' + jsName + '"'));
  const paths = [
    "../../studio/static/fonts/ReplicaLL-Regular.otf", "../../studio/static/fonts/ReplicaLL-Bold.otf",
    "../../studio/static/fonts/HarrietText-BoldItalic.otf",
    jsName, "index.html", cssName, "pdf-engine/layout.typ", "pdf-engine/theme.typ",
    worker + pdfTag,
    ...[
      "compiler.wasm" + tag(await readFile(entry("pdf-engine/runtime/compiler.wasm"))),
      "DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSerif.ttf",
      "DejaVuSerif-Bold.ttf", "DejaVuSerif-Italic.ttf", "DejaVuSerif-BoldItalic.ttf",
      "viewer/pdf.mjs", "viewer/pdf.worker.mjs",
      ...(brandLocal ? ["brand-positive.svg", "brand-negative.svg"] : []),
      ...(reformLocal ? ["dehyph-reformed.pat", "Dehyph-Reformed-LICENSE.txt"] : []),
      ...(swissLocal ? ["dech.wasm", "hyph-de-ch.dic"] : []),
    ].map((file) => "pdf-engine/runtime/" + file),
  ].sort();
  let bytes = 0;
  const entries = [];
  for (const path of paths) {
    const data = await readFile(entry(path.split("?")[0]));
    if (!data.length) throw Error("Empty offline app file: " + path);
    bytes += data.length;
    if (bytes > 80 * 1024 * 1024) throw Error("Offline pack exceeds 80 MiB.");
    entries.push([path, "sha256-" + createHash("sha256").update(data).digest("base64")]);
  }
  const version = createHash("sha256").update(source).update(JSON.stringify(entries)).digest("hex");
  await writeFile(entry("offline-worker.js"),
    "const BUNDLE = " + JSON.stringify({ version, bytes, entries }) + ";\n" + source);
}
