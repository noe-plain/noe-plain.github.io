"use strict";
const MKWSignatureBanner = (() => {
  const templateId = "mkw-e-mail-signatur",
    requested =
      new URLSearchParams(location.search).get("vorlage") === "e-mail-signatur",
    token = requested && location.hash.slice(1),
    canSend =
      typeof BroadcastChannel === "function" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token || "");
  let projectId,
    running = false;
  const panel = $("#signatureBannerActions"),
    send = $("#signatureBannerSend"),
    save = $("#signatureBannerDownload");
  function sync() {
    panel.hidden = !projectId || projectId !== p.projectId;
    send.hidden = !canSend;
  }
  function created(id) {
    if (id === templateId) projectId = p.projectId;
  }
  function transfer(blob) {
    const id = crypto.randomUUID();
    const channel = new BroadcastChannel("mkw-banner:" + token);
    return new Promise((resolve, reject) => {
      const release = () => {
        clearTimeout(timer);
        channel.close();
      };
      const timer = setTimeout(() => {
        release();
        reject(
          Error(
            "Der Signatur-Tab antwortet nicht. Du kannst den Banner als JPG speichern.",
          ),
        );
      }, 4500);
      channel.onmessage = ({ data }) => {
        if (data?.kind !== "result" || data.id !== id) return;
        release();
        if (data.ok === true) resolve(data.hasConcertURL === true);
        else
          reject(
            Error(
              "Der Signatur-Tab konnte den Banner nicht übernehmen. Bitte nochmals versuchen.",
            ),
          );
      };
      try {
        channel.postMessage({ kind: "banner", id, blob });
      } catch (error) {
        release();
        reject(error);
      }
    });
  }
  async function exportBanner(direct) {
    if (running || projectId !== p.projectId) return;
    const [board] = p.boards;
    const notice = (message, error = false) =>
      MKWFields.notice($("#exportStatus"), message, error);
    if (p.boards.length !== 1 || board?.w !== 840 || board?.h !== 360) {
      notice(
        "Ein Konzertbanner braucht eine Zeichenfläche mit 840 × 360 px.",
        true,
      );
      return;
    }
    running = save.disabled = send.disabled = true;
    notice("Konzertbanner wird erstellt …");
    try {
      const id = p.projectId,
        sourceRevision = revision;
      const { blob } = await encodedBoard(board, {
        format: "jpg",
        quality: 92,
        transparent: false,
      });
      if (
        id !== p.projectId ||
        sourceRevision !== revision ||
        !$("#exportDialog").open
      )
        return;
      if (direct) {
        const hasConcertURL = await transfer(blob);
        notice(
          hasConcertURL
            ? "Konzertbanner übernommen. Konzert-URL beibehalten."
            : "Konzertbanner übernommen. Jetzt im Signatur-Tab die Konzert-URL eintragen.",
        );
      } else {
        download(blob, MKW.projectName(p.meta) + "-Konzertbanner.jpg");
        notice("Konzertbanner als JPG gespeichert.");
      }
    } catch (error) {
      notice(error.message, true);
    } finally {
      running = save.disabled = send.disabled = false;
    }
  }
  send.onclick = () => exportBanner(true);
  save.onclick = () => exportBanner(false);
  return { requested, templateId, sync, created };
})();
