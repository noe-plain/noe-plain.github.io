const BUNDLE = {"version":"c977ded223d13930d81c14283f0b81183733ccf760f50cbc37d15f20b00ae77e","bytes":34844842,"entries":[["../../studio/static/fonts/HarrietText-BoldItalic.otf","sha256-U2wZpU5qfg5RYJAVsSUsjBcfSNYx84eK4tA2qCH6a3s="],["../../studio/static/fonts/ReplicaLL-Bold.otf","sha256-1y5wM/dW+wyNZdrdi1qUNF1wsb3VBRBbkeXjOXTuHOo="],["../../studio/static/fonts/ReplicaLL-Regular.otf","sha256-VUZfrH1BbiouWDSwvE4flZtV86CWei2Uv6bymFheoy8="],["editor.bundle.mjs?v=172c9f64d86f9b2c","sha256-FyyfZNhvmyzJrsFzQt5BWKeQlHjFBKCimSNCaLcyvpI="],["editor.css?v=5eedcd546152d6c5","sha256-Xu3NVGFS1sWA+zgmLH2HGqKrz7ghKYnqfN+OfJmoBtc="],["index.html","sha256-4z9xEtxDGNez1gdfyMJCkmSbAoLIMvdy9bvLwXRCmbQ="],["pdf-engine/layout.typ","sha256-7RCu/BRTkOuwbP/StXrxYm+ZHt50YhosBuwaM18VpLY="],["pdf-engine/runtime/Dehyph-Reformed-LICENSE.txt","sha256-9UXF/0Bq4MMBPq6ZFvR9ROvsy0D45EtjHbeLdplTq7Q="],["pdf-engine/runtime/DejaVuSans-Bold.ttf","sha256-XBJHrO9/K4UioxdCx21q3LVWm6zAvnzqpNw53SUs6JU="],["pdf-engine/runtime/DejaVuSans.ttf","sha256-rnt4VeEVpZZtixs/gPJUzMEX7Ib5ll4gLuKUBFODcoA="],["pdf-engine/runtime/DejaVuSerif-Bold.ttf","sha256-hHsz4Tkl8Z/4fk2TTWs898rDXOFkJPb2cOQMLzd88t8="],["pdf-engine/runtime/DejaVuSerif-BoldItalic.ttf","sha256-5GYtC8+QOaXR+3tS+WSuvd5FY76eWoUhKZk29IGMCrI="],["pdf-engine/runtime/DejaVuSerif-Italic.ttf","sha256-HXR22kR/lFWkfEGt/WrCsfwbZeZg8+pL82EoUGx+CUw="],["pdf-engine/runtime/DejaVuSerif.ttf","sha256-jywQO/o/1d5x8bkrGPIZBrWiaHH7fhmppMmvU5w8x6s="],["pdf-engine/runtime/brand-negative.svg","sha256-s2yGjQ2PuEFXtYEJ/fJ4cL7NCsKlM8ZyNa2yzHlN5V4="],["pdf-engine/runtime/brand-positive.svg","sha256-deNFxQsHwrSKVFNzBpCJqBj1uL2OYfI0VmG9Ez2MpF0="],["pdf-engine/runtime/compiler.wasm?v=1fc968438a672366","sha256-H8loQ4pnI2bf7DnJbIQsJu0pyv9OsbyqsZpsYIZ95f0="],["pdf-engine/runtime/dehyph-reformed.pat","sha256-5s3aDkfvodrxZz7Uc351yCb2wMKgdPAhoowvsHatZNY="],["pdf-engine/runtime/viewer/pdf.mjs","sha256-UirSyDvIoAEOfwzGDQiSt3yNK/LJcC3BIogxHZQnD0I="],["pdf-engine/runtime/viewer/pdf.worker.mjs","sha256-tMg1Pe0NiNLiAJV0op604MP/fpQuzfUe9fcVZqlmfzE="],["pdf-engine/runtime/worker.mjs?v=ceb8b64fa9d58e56","sha256-zri2T6nVjlZ5pKkt4uAYdNWcuJrmYFNtLQFnxmswgy4="],["pdf-engine/theme.typ","sha256-YXomDtWKnaLNvArdrUTXUazwaTr88hlOmHg85Ute0LU="]]};
/* Filled by prepare-offline.mjs with integrity hashes of static app files. */
const scope = new URL(self.registration.scope);
const prefix = "dossier-editor:" + scope.pathname + ":";
const key = prefix + BUNDLE.version;
const paths = new Map(BUNDLE.entries.map(([path, integrity]) => [new URL(path, scope).href, integrity]));
const indexPage = new URL("index.html", scope).href;

function cachePack() {
  return caches.open(key).then((cache) => cache.addAll(
    [...paths].map(([url, integrity]) => new Request(url, {
      integrity, cache: "reload", credentials: "omit", mode: "same-origin", redirect: "error",
    })),
  ));
}
async function hasPack() {
  const cache = await caches.open(key);
  const cached = new Set((await cache.keys()).map((request) => request.url));
  return [...paths.keys()].every((url) => cached.has(url));
}
self.addEventListener("install", (event) => {
  // Existing offline installs keep their version until all tabs close.
  event.waitUntil(cachePack().then(() => {
    // First opt-in only: the prior network worker has no cached version.
    if (self.registration.active?.scriptURL === new URL("startup-worker.mjs", scope).href)
      return self.skipWaiting();
  }).catch(async (error) => {
    await caches.delete(key);
    throw error;
  }));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    if (await hasPack()) {
      await caches.delete("dossier-compiler:" + scope.pathname + "pdf-engine/runtime/compiler.wasm");
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== key) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || event.request.headers.has("range")) return;
  const url = event.request.url;
  const known = event.request.mode === "navigate"
    ? (url === scope.href || url === indexPage ? indexPage : null)
    : (paths.has(url) ? url : null);
  if (!known) return;
  event.respondWith((async () => {
    const cache = await caches.open(key);
    return (await cache.match(known)) || fetch(event.request);
  })());
});
self.addEventListener("message", (event) => {
  const { action } = event.data ?? {};
  const port = event.ports[0];
  if (!port || !event.source?.url?.startsWith(scope.href) ||
      !["status", "repair"].includes(action)) return;
  event.waitUntil((async () => {
    try {
      if (action === "repair" && !(await hasPack())) await cachePack();
      port.postMessage({ ok: await hasPack(), bytes: BUNDLE.bytes });
    } catch {
      port.postMessage({ ok: false });
    }
  })());
});
