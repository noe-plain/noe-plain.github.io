import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
await mkdir("dist", { recursive: true });
for (const file of ["index.html", "page.mjs"]) await copyFile(file, join("dist",file));
const fonts = process.env.DEJAVU_FONT_DIR ?? "/usr/share/fonts/truetype/dejavu";
for (const file of ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSerif.ttf"])
  await copyFile(join(fonts, file), join("dist", file));
await copyFile(
  "node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm",
  "dist/compiler.wasm",
);
const fixture = await readFile("../fixture.typ", "utf8");
await writeFile("dist/fixture.typ", fixture.replaceAll("Libertinus Serif", "DejaVu Serif"));
await build({ entryPoints: ["worker.mjs"], bundle: true, platform: "browser", format: "esm", outfile: "dist/worker.mjs" });
