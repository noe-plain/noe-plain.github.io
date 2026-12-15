import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build } from "esbuild";

const dir = new URL("./", import.meta.url);
const app = new URL("../../app/pdf-engine/", dir);
const out = new URL("runtime/", app);
await mkdir(out, { recursive: true });
const fonts = process.env.DEJAVU_FONT_DIR ?? "/usr/share/fonts/truetype/dejavu";
const license =
  process.env.DEJAVU_LICENSE ?? "/usr/share/doc/fonts-dejavu-core/copyright";
for (const file of [
  "DejaVuSans.ttf",
  "DejaVuSans-Bold.ttf",
  "DejaVuSerif.ttf",
  "DejaVuSerif-Bold.ttf",
  "DejaVuSerif-Italic.ttf",
  "DejaVuSerif-BoldItalic.ttf",
])
  await copyFile(join(fonts, file), new URL(file, out));
await copyFile(license, new URL("DejaVu-LICENSE.txt", out));
// The two pinned packages use the same Apache-2.0 license; only the
// typst.ts package includes its text. Distribution notices are checked separately.
await copyFile(
  new URL("node_modules/@myriaddreamin/typst.ts/LICENSE", dir),
  new URL("Typst-ts-LICENSE.txt", out),
);
await copyFile(
  new URL(
    "node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm",
    dir,
  ),
  new URL("compiler.wasm", out),
);
await build({
  entryPoints: [fileURLToPath(new URL("worker-entry.mjs", app))],
  nodePaths: [fileURLToPath(new URL("node_modules/", dir))],
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  outfile: fileURLToPath(new URL("worker.mjs", out)),
});

// Keep the viewer and its worker on the same origin and at the same version.
// Only the display/parse layers are used; no generic viewer or scripting sandbox.
const pdfjs = new URL("node_modules/pdfjs-dist/", dir);
const viewer = new URL("viewer/", out);
await mkdir(viewer, { recursive: true });
for (const [src, dst] of [
  ["LICENSE", "LICENSE.txt"],
  ["legacy/build/pdf.min.mjs", "pdf.mjs"],
  ["legacy/build/pdf.worker.min.mjs", "pdf.worker.mjs"],
])
  await copyFile(new URL(src, pdfjs), new URL(dst, viewer));
