// Probe only. Any attempted host access other than standard diagnostics fails.
class SandboxExit extends Error {}
export async function openProbe(wasm, dictionary) {
  const module = await WebAssembly.compile(wasm);
  let e;
  const wasi = Object.fromEntries(
    WebAssembly.Module.imports(module).map(({ module, name, kind }) => {
      if (module !== "wasi_snapshot_preview1" || kind !== "function" ||
          !["proc_exit", "fd_close", "fd_seek", "fd_write", "fd_prestat_get", "fd_prestat_dir_name", "random_get"].includes(name))
        throw Error("Unexpected WASM host import: " + module + "." + name);
      return [name, (ptr, length) => {
        if (name === "random_get") {
          if (length > 65536) return 28; // WASI EINVAL.
          crypto.getRandomValues(new Uint8Array(e.memory.buffer, ptr, length));
          return 0;
        }
        if (name === "proc_exit") throw new SandboxExit("Hyphenator stopped.");
        return 8; // WASI EBADF: no file descriptors available.
      }];
    }),
  );
  ({ exports: e } = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi }));
  e._initialize();
  const bytes = () => new Uint8Array(e.memory.buffer);
  function allocate(size) {
    const pointer = e.dech_alloc(size);
    if (!pointer) throw Error("Hyphenator allocation failed.");
    return pointer;
  }
  const data = allocate(dictionary.byteLength);
  try {
    bytes().set(dictionary, data);
    if (e.dech_open(data, dictionary.byteLength)) throw Error("Dictionary not loaded.");
  } finally {
    e.dech_free(data);
  }
  const scratch = allocate(320);
  let closed = false;
  return {
    positions(word, { left = 3, right = 3, minWord = 7 } = {}) {
      if (closed) throw Error("Hyphenator closed.");
      if (word.length < minWord || word.length < left + right ||
          word.length > 160 || !/^\p{L}+$/u.test(word)) return [];
      const ascii = word.toLocaleLowerCase("de-CH");
      if (ascii.length !== word.length || [...ascii].some((c) => c.charCodeAt(0) > 255)) return [];
      const mem = bytes();
      for (let i = 0; i < ascii.length; i++) mem[scratch + i] = ascii.charCodeAt(i);
      if (e.dech_breaks(scratch, ascii.length, scratch + 160, left, right))
        throw Error("Word could not be hyphenated.");
      return [...bytes().subarray(scratch + 160, scratch + 160 + ascii.length)]
        .flatMap((stop, i) => stop ? [i + 1] : []);
    },
    close() {
      if (closed) return;
      closed = true;
      e.dech_free(scratch);
      e.dech_close();
    },
  };
}
