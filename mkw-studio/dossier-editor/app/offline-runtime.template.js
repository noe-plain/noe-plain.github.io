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
