import {
  CompileFormatEnum,
  createTypstCompiler,
} from "@myriaddreamin/typst.ts/compiler";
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
function initialize() {
  return (ready ??= (async () => {
    const compiler = createTypstCompiler();
    const [layout, ...fonts] = await Promise.all([
      fetchLocal("../layout.typ").then((r) => r.text()),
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
      beforeBuild: [loadFonts(fonts, { assets: false })],
    });
    compiler.addSource(layoutPath, layout);
    return compiler;
  })());
}

let pending = Promise.resolve();
self.addEventListener("message", ({ data }) => {
  pending = pending.then(async () => {
    try {
      const compiler = await initialize();
      try {
        // Font and source paths are fixed. User content is exclusively JSON.
        compiler.mapShadow(
          dataPath,
          new TextEncoder().encode(JSON.stringify(data.model)),
        );
        for (const item of data.rasters)
          compiler.mapShadow(item.path, item.bytes);
        const { result, diagnostics } = await compiler.compile({
          root: "/",
          mainFilePath: layoutPath,
          format: CompileFormatEnum.pdf,
        });
        if (!result?.byteLength) throw new Error(JSON.stringify(diagnostics));
        const bytes = new Uint8Array(result).buffer;
        self.postMessage({ id: data.id, bytes }, [bytes]);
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
