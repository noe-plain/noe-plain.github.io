import { saveProject, loadProject } from './project.mjs?v=20261227-store-photos';

self.onmessage = async event => {
  try {
    const { action, payload } = event.data;
    const options = { onProgress: progress => self.postMessage({ progress }) };
    let result;
    if (action === 'save') result = await saveProject(payload, {
      ...options,
      async resolveImage(image) {
        const url = new URL(image.src, self.location.href), root = new URL('../../images/diashow/irland/', self.location.href);
        if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) throw Error('Eine Bildquelle ist nicht verfügbar.');
        const response = await fetch(url, { cache: 'force-cache' }); if (!response.ok) throw Error('Ein Standardbild konnte nicht geladen werden. Bitte die Verbindung prüfen und erneut speichern.');
        return response.blob();
      }
    });
    else if (action === 'open') result = await loadProject(payload, options);
    else throw Error('Unbekannter Vorgang.');
    self.postMessage({ result });
  } catch (error) {
    const message = error instanceof TypeError || error instanceof RangeError || typeof error.code === 'number'
      ? 'Die Datei konnte nicht vollständig gelesen werden. Bitte eine unbeschädigte Diashow-ZIP verwenden und beim Speichern die Verbindung zu den Standardbildern prüfen.'
      : error.message || 'Die Diashow konnte nicht verarbeitet werden.';
    self.postMessage({ error: message });
  }
};
