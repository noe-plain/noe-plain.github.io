import { createTypstCompiler, CompileFormatEnum } from "@myriaddreamin/typst.ts/compiler";
import { loadFonts } from "@myriaddreamin/typst.ts/options.init";
let ready;
function initialize() {
  return ready ??= (async () => {
    const compiler = createTypstCompiler();
    const fonts = await Promise.all(
      ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSerif.ttf"].map(async (name) => {
        const response = await fetch(new URL(name, location.href));
        if (!response.ok) throw new Error("Testschrift fehlt: " + name);
        return new Uint8Array(await response.arrayBuffer());
      }),
    );
    await compiler.init({
      getModule: () => new URL("compiler.wasm", location.href).href,
      beforeBuild: [loadFonts(fonts, { assets: false })],
    });
    return compiler;
  })();
}
self.onmessage = async ({ data }) => {
  try {
    const t0 = performance.now();
    const compiler = await initialize();
    const t1 = performance.now();
    compiler.addSource("/fixture.typ", data);
    const { result, diagnostics } = await compiler.compile({
      root: "/", mainFilePath: "/fixture.typ", format: CompileFormatEnum.pdf,
    });
    if (!result?.byteLength) throw new Error(JSON.stringify(diagnostics));
    const bytes = new Uint8Array(result).buffer;
    self.postMessage({ bytes, initMs: t1 - t0, compileMs: performance.now() - t1 }, [bytes]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
