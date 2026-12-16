import { applyPdfExceptions } from "../dossier-hyphen.mjs";
import { openProbe } from "../../prototype/hyphen-wasm/probe-loader.mjs";
import { createTypstCompiler } from "@myriaddreamin/typst.ts/compiler";
import { loadFonts } from "@myriaddreamin/typst.ts/options.init";

const layoutPath = "/dossier.typ";
const dataPath = "/dossier.json";
let ready;
async function fetchLocal(path) {
  const response = await fetch(new URL(path, self.location.href));
  if (!response.ok)
    throw new Error(
      "Eine benötigte PDF-Komponente konnte nicht geladen werden.",
    );
  return response;
}
function initialize(localFonts = []) {
  return (ready ??= (async () => {
    const compiler = createTypstCompiler();
    const [layout, theme, ...fonts] = await Promise.all([
      fetchLocal("../layout.typ").then((r) => r.text()),
      fetchLocal("../theme.typ").then((r) => r.text()),
      ...[
        "DejaVuSans.ttf",
        "DejaVuSans-Bold.ttf",
        "DejaVuSerif.ttf",
        "DejaVuSerif-Bold.ttf",
        "DejaVuSerif-Italic.ttf",
        "DejaVuSerif-BoldItalic.ttf",
      ].map((name) =>
        fetchLocal(name).then(
          async (r) => new Uint8Array(await r.arrayBuffer()),
        ),
      ),
    ]);
    await compiler.init({
      getModule: () => new URL("compiler.wasm", self.location.href).href,
      beforeBuild: [loadFonts([...localFonts, ...fonts], { assets: false })],
    });
    compiler.addSource(layoutPath, layout);
    compiler.addSource("/theme.typ", theme);
    if (__DOSSIER_BRAND_LOCAL__) {
      for (const mode of ["positive", "negative"]) {
        const file = "brand-" + mode + ".svg";
        compiler.mapShadow("/" + file, new Uint8Array(await (await fetchLocal(file)).arrayBuffer()));
      }
    }
    return compiler;
  })());
}

let swiss;
async function hashMatches(bytes, hash) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") === hash;
}
function openSwiss() {
  return (swiss ??= (async () => {
    const [code, data] = await Promise.all(
      ["dech.wasm", "hyph-de-ch.dic"].map(async (file) => {
        const response = await fetch(new URL(file, self.location.href), {
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error("Komponente nicht verfügbar.");
        return new Uint8Array(await response.arrayBuffer());
      }),
    );
    if (!(await hashMatches(code, "938afa3df0e745202a11828aac55ed4c9b7dc4030ce7b1c5c22d7e6efe5c8181")) ||
        !(await hashMatches(data, "825159436515ab150d3da0ddf5eedb814c0ec6c7eec98fbd53e3ba5b2a4a1443")))
      throw new Error("Trennmuster nicht verifiziert.");
    return openProbe(code, data);
  })().catch(() => null));
}
async function prepareText(model) {
  const settings = model.hyphenation;
  delete model.hyphenation;
  if (!settings.enabled) return "off";
  const engine = __DOSSIER_SWISS_LOCAL__ ? await openSwiss() : null;
  if (!engine) {
    applyPdfExceptions(model.blocks, settings);
    return __DOSSIER_SWISS_LOCAL__ ? "unavailable" : "manual";
  }
  // A failed optional engine must never corrupt the manual fallback.
  const copy = structuredClone(model.blocks);
  try {
    applyPdfExceptions(copy, settings, (word, options) => engine.positions(word, options));
    model.blocks = copy;
    return "swiss";
  } catch {
    engine.close();
    swiss = Promise.resolve(null);
    applyPdfExceptions(model.blocks, settings);
    return "unavailable";
  }
}

let pending = Promise.resolve();
self.addEventListener("message", ({ data }) => {
  pending = pending.then(async () => {
    try {
      const compiler = await initialize(data.pdfFonts);
      const hyphenation = await prepareText(data.model);
      data.model.brandLogo = __DOSSIER_BRAND_LOCAL__;
      try {
        // Font and source paths are fixed. User content is exclusively JSON.
        compiler.mapShadow(
          dataPath,
          new TextEncoder().encode(JSON.stringify(data.model)),
        );
        for (const item of data.rasters)
          compiler.mapShadow(item.path, item.bytes);
        const { result, positions, layout } = await compiler.runWithWorld(
          { root: "/", mainFilePath: layoutPath },
          async (world) => {
            const { result, diagnostics } = world.pdf();
            if (!result?.byteLength) throw new Error(JSON.stringify(diagnostics));
            // Query the same paginated world already used to export the PDF.
            // Navigation metadata must never block a valid PDF download.
            try {
              const [report = {}] = await world.query({
                selector: "<dossier-page-map>",
                field: "value",
              });
              return { result, positions: report.positions ?? [], layout: Array.isArray(report.split) && Array.isArray(report.rasters) ? { split: report.split, rasters: report.rasters } : null };
            } catch {
              return { result, positions: [], layout: null };
            }
          },
        );
        const bytes = new Uint8Array(result).buffer;
        self.postMessage({ id: data.id, bytes, positions, layout, hyphenation }, [bytes]);
      } finally {
        compiler.unmapShadow(dataPath);
        for (const item of data.rasters) compiler.unmapShadow(item.path);
      }
    } catch (error) {
      self.postMessage({
        id: data.id,
        error: String(error.message).slice(0, 2000),
      });
    }
  });
});
