import { prepareBrand } from "./prepare-brand.mjs";
import { prepareOffline } from "./prepare-offline.mjs";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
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
const optional = [
  ["DOSSIER_SWISS_WASM", "dech.wasm", "938afa3df0e745202a11828aac55ed4c9b7dc4030ce7b1c5c22d7e6efe5c8181"],
  ["DOSSIER_SWISS_DICTIONARY", "hyph-de-ch.dic", "825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443"],
];
const swissLocal = optional.some(([env]) => process.env[env]);
if (swissLocal) {
  // Local proof only. Verify both artifacts before copying either one.
  for (const [env, , hash] of optional) {
    if (!process.env[env] || createHash("sha256").update(await readFile(process.env[env])).digest("hex") !== hash)
      throw new Error(`Provide verified local bytes for ${env}.`);
  }
}
for (const [env, name] of optional) {
  const target = new URL(name, out);
  if (swissLocal) await copyFile(process.env[env], target);
  else await rm(target, { force: true });
}
const brandLocal = await prepareBrand(out);
await build({
  entryPoints: [fileURLToPath(new URL("worker-entry.mjs", app))],
  nodePaths: [fileURLToPath(new URL("node_modules/", dir))],
  bundle: true,
  define: {
    __DOSSIER_SWISS_LOCAL__: JSON.stringify(swissLocal),
    __DOSSIER_BRAND_LOCAL__: JSON.stringify(brandLocal),
    __DOSSIER_STUDIO_FONTS__: JSON.stringify(process.env.DOSSIER_STUDIO_FONTS === "1"),
  },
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

await prepareOffline(new URL("../", app), swissLocal, brandLocal);
