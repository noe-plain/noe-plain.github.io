import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

export async function prepareOffline(app, swissLocal, brandLocal, reformLocal) {
  const entry = (name) => new URL(name, app);
  const source = await readFile(entry("offline-runtime.template.js"), "utf8");
  const top = (await readdir(app, { withFileTypes: true }))
    .filter((file) => file.isFile() && /^(?:dossier|editor)-[a-z-]+\.mjs$/.test(file.name))
    .map(({ name }) => name);
  const zip = "../../studio/static/mkw-zip/";
  const writer = await readFile(entry(zip + "zip-writer.mjs"), "utf8");
  const versionedReader = /from ["']\.\/(zip-reader\.mjs\?v=[a-z0-9]+)["']/.exec(writer)?.[1];
  const paths = [
    "../../studio/static/ui-colour-model.js",
    "../../studio/static/fonts/ReplicaLL-Regular.otf", "../../studio/static/fonts/ReplicaLL-Bold.otf",
    ...top, "editor.mjs", "index.html", "editor.css", "pdf-engine/layout.typ", "pdf-engine/theme.typ",
    ...[
      "compiler.wasm", "worker.mjs",
      "DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSerif.ttf",
      "DejaVuSerif-Bold.ttf", "DejaVuSerif-Italic.ttf", "DejaVuSerif-BoldItalic.ttf",
      "viewer/pdf.mjs", "viewer/pdf.worker.mjs",
      ...(brandLocal ? ["brand-positive.svg", "brand-negative.svg"] : []),
      ...(reformLocal ? ["dehyph-reformed.pat", "Dehyph-Reformed-LICENSE.txt"] : []),
      ...(swissLocal ? ["dech.wasm", "hyph-de-ch.dic"] : []),
    ].map((file) => "pdf-engine/runtime/" + file),
    zip + "zip-reader.mjs",
    zip + "zip-writer.mjs",
    ...(versionedReader ? [zip + versionedReader] : []),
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
