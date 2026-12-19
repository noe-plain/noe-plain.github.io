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
const reformSource = process.env.DOSSIER_REFORMED_PATTERNS_DIR;
const reformFiles = [
  ["dehyphn-x-2024-02-28.pat", "dehyph-reformed.pat", "e6cdda0e47efa1daf1673ed4737e75c826f6c0c2a074f021a28c2fb076ad64d6"],
  ["LICENSE.data", "Dehyph-Reformed-LICENSE.txt", "f545c5ff406ae0c3013eae9916f47d44ebeccb40f8e44b631db78b769953abb4"],
];
if (reformSource) {
  for (const [src, , hash] of reformFiles)
    if (createHash("sha256").update(await readFile(join(reformSource, src))).digest("hex") !== hash)
      throw new Error("Reformed patterns and their licence must match upstream bytes.");
}
for (const [src, dst] of reformFiles) {
  if (reformSource) await copyFile(join(reformSource, src), new URL(dst, out));
  else await rm(new URL(dst, out), { force:true });
}
const brandLocal = await prepareBrand(out);
await build({
  entryPoints: [fileURLToPath(new URL("worker-entry.mjs", app))],
  nodePaths: [fileURLToPath(new URL("node_modules/", dir))],
  bundle: true,
  define: {
    __DOSSIER_COMPILER_HASH__: JSON.stringify(createHash("sha256").update(await readFile(new URL("compiler.wasm", out))).digest("hex").slice(0, 16)),
    __DOSSIER_SWISS_LOCAL__: JSON.stringify(swissLocal),
    __DOSSIER_BRAND_LOCAL__: JSON.stringify(brandLocal),
    __DOSSIER_REFORMED_PATTERNS__: JSON.stringify(Boolean(reformSource)),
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

await prepareOffline(new URL("../", app), swissLocal, brandLocal, Boolean(reformSource));
