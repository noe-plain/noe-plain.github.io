export function bindOffline(button, status) {
  if (!("serviceWorker" in navigator) || !isSecureContext) {
    status.textContent = "Offline-Vorbereitung ist in diesem Browser nicht verfügbar.";
    return;
  }
  const service = navigator.serviceWorker;
  const url = new URL("./offline-worker.js", import.meta.url);
  const scope = new URL("./", url);
  // Never replace an existing offline installation. Serialise the first
  // opt-in with registration so a slow startup cannot undo the choice.
  const startup = service.getRegistration(scope.href).then(existing => {
    if (existing || !navigator.onLine) return;
    return service.register(new URL("startup-worker.mjs", scope), {
      scope: scope.href, updateViaCache: "none",
    });
  }).catch(() => {});
  let busy = false;
  function own(worker) {
    return worker?.scriptURL === url.href;
  }
  function ask(worker, action, timeout = 3000) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(Error("Offline-Paket nicht erreichbar."));
      }, timeout);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(data);
      };
      worker.postMessage({ action }, [channel.port2]);
    });
  }
  async function inspect() {
    try {
      if (!own(service.controller)) return false;
      const result = await ask(service.controller, "status");
      if (result.ok) {
        status.textContent = "Offline bereit. Dein Browser kann den Editor und die PDF-Funktion ohne Internet öffnen.";
        button.textContent = "Offline-Paket prüfen";
        return true;
      }
      status.textContent = "Das Offline-Paket ist unvollständig. Stelle es erneut bereit, solange du Internet hast.";
    } catch {
      status.textContent = "Das Offline-Paket konnte nicht bestätigt werden.";
    }
    return false;
  }
  async function waitInstall(worker) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(Error("Bereitstellung dauert länger.")), 90000);
      function finish(error) {
        clearTimeout(timer);
        worker.removeEventListener("statechange", check);
        if (error) reject(error);
        else resolve();
      }
      function check() {
        if (worker.state === "redundant") finish(Error("Offline-Paket unvollständig."));
        if (["installed", "activated"].includes(worker.state)) finish();
      }
      worker.addEventListener("statechange", check);
      check();
    });
  }
  // Never switch assets underneath a working document or force a reload.
  function watchUpdates() {
    if (!own(service.controller)) return;
    service.getRegistration(scope.href).then(registration => {
      if (registration?.scope !== scope.href) return;
      const notice = document.getElementById("offline-update");
      function refresh() {
        notice.hidden = !own(registration.waiting);
      }
      function observeInstall() {
        registration.installing?.addEventListener("statechange", refresh);
        refresh();
      }
      registration.addEventListener("updatefound", observeInstall);
      service.addEventListener("controllerchange", refresh);
      observeInstall();
    }).catch(() => {}); // The existing offline pack still works without update checks.
  }
  button.disabled = false;
  void inspect();
  if (own(service.controller)) watchUpdates();
  else service.addEventListener("controllerchange", function activated() {
    if (!own(service.controller)) return;
    service.removeEventListener("controllerchange", activated);
    watchUpdates();
  });
  service.addEventListener("controllerchange", () => void inspect());
  button.addEventListener("click", async () => {
    if (busy) return;
    busy = button.disabled = true;
    status.textContent = "Offline-Paket wird geprüft und bei Bedarf geladen …";
    try {
      if (own(service.controller)) {
        const result = await ask(service.controller, "repair", 90000);
        if (!result.ok || !(await inspect())) throw Error("Paket unvollständig.");
        // Online/offline does not affect the verified active pack; fetch
        // the new worker only while online, retaining this one if it fails.
        if (navigator.onLine) {
          const registration = await service.getRegistration(scope.href);
          if (registration?.scope === scope.href) await registration.update().catch(() => {});
        }
      } else {
        await startup;
        const registration = await service.register(url, { scope: scope.href, updateViaCache: "none" });
        if (registration.installing) await waitInstall(registration.installing);
        if (!own(service.controller) && own(registration.active)) await waitInstall(registration.active);
        if (!(await inspect()))
          status.textContent = "Offline-Paket vorbereitet. Schliess alle Dossier-Tabs und öffne den Editor erneut, um es zu aktivieren.";
      }
    } catch {
      if (!(await inspect()))
        status.textContent = "Das Offline-Paket konnte nicht bereitgestellt werden. Deine Projektdateien bleiben unverändert.";
    } finally {
      busy = button.disabled = false;
    }
  });
}
