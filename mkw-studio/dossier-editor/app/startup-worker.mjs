// Network-only resilience on return visits. No document data or persistent
// cache. Offline mode replaces this worker only after explicit opt-in.
const base = new URL(self.registration.scope);
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const path = url.pathname.slice(base.pathname.length);
  const entry = path === "" || path === "index.html";
  // Only retry the app shell. Firefox can terminate streams proxied by
  // this worker after 30 s. The PDF engine handles its own network retries.
  if (!entry && !["editor.css", "editor.bundle.mjs"].includes(path)) return;
  event.respondWith((async () => {
    // Revalidate the entry page. Fingerprinted assets can use the HTTP cache.
    const init = entry ? { cache: "no-cache" } : {};
    try {
      const response = await fetch(request, init);
      if (![502, 503, 504].includes(response.status)) return response;
    } catch (error) {
      if (request.signal.aborted) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    return fetch(request, { cache: "reload" });
  })());
});
