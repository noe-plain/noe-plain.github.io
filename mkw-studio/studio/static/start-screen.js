"use strict";
// Tool-only start artwork. This service never touches a project or its assets.
const MKWStartScreen = (() => {
  const dialog = document.querySelector("#startDialog"),
    settings = document.querySelector("#settingsDialog"),
    card = document.createElement("section"),
    notice = document.createElement("p");
  card.className = "settings-start-background";
  card.innerHTML = `<h3>Startbild</h3><p>Das Bild füllt die Fläche neben dem Startmenü oder bei schmalen Fenstern darüber. Der Ausschnitt bleibt mittig. Deine Designs bleiben unverändert.</p>
    <figure class="start-image-figure">
      <div class="settings-start-background-preview" data-preview-mode="layout">
        <span id="startBackgroundDefault">Standardhintergrund aus deiner Hauptfarbe</span>
        <img id="startBackgroundPreview" alt="" hidden decoding="async">
      </div>
      <figcaption id="startBackgroundCaption">Mittiger Ausschnitt auf der Startseite.</figcaption>
    </figure>
    <div id="startBackgroundView" hidden>
      <label><input id="startBackgroundFull" type="checkbox"> Ganzes Bild anzeigen</label>
    </div>
    <div class="settings-start-background-actions">
      <button id="chooseStartBackground" type="button" aria-describedby="startBackgroundHelp">Bild auswählen</button>
      <button id="removeStartBackground" type="button" disabled>Entfernen</button>
    </div>
    <small id="startBackgroundHelp">JPG, PNG oder WebP bis 32 MB.</small>
    <input id="startBackgroundFile" type="file" accept="image/jpeg,image/png,image/webp" hidden>
    <p id="startBackgroundStatus" role="status"></p>`;
  document.querySelector("#settings-panel-general").append(card);
  MKWSettings.register(
    "background",
    "general",
    ".settings-start-background",
    "Startbild",
    "Ein Bild für die Startseite auswählen oder entfernen.",
    "hintergrund foto bild startseite",
  );
  notice.id = "startBackgroundNotice";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  document.querySelector("#startStatus").after(notice);
  const choose = card.querySelector("#chooseStartBackground"),
    remove = card.querySelector("#removeStartBackground"),
    file = card.querySelector("#startBackgroundFile"),
    placeholder = card.querySelector("#startBackgroundPreview"),
    frame = placeholder.parentElement,
    empty = card.querySelector("#startBackgroundDefault"),
    caption = card.querySelector("#startBackgroundCaption"),
    view = card.querySelector("#startBackgroundView"),
    full = card.querySelector("#startBackgroundFull"),
    shortcut = document.createElement("button"),
    status = card.querySelector("#startBackgroundStatus");
  shortcut.id = "startBackgroundShortcut";
  shortcut.type = "button";
  shortcut.textContent = "Startbild wählen";
  shortcut.onclick = () => {
    document.querySelector("#settings").onclick();
    MKWSettings.select("general", { animate: false });
    choose.focus();
  };
  let currentImage = null,
    generation = 0,
    loaded = false,
    loading = false,
    locks = 0,
    working = false,
    available = false,
    mutation = Promise.resolve();
  const maxBytes = 2 * 1024 * 1024;
  function controls() {
    choose.disabled = working || locks > 0;
    remove.disabled = working || locks > 0 || !available;
    choose.textContent = available ? "Bild ersetzen" : "Bild auswählen";
    shortcut.textContent = available ? "Startbild ändern" : "Startbild wählen";
  }
  function showPreview() {
    if (!settings.open) return;
    const showFull = !!currentImage && full.checked,
      displayed = frame.querySelector("img"),
      next = currentImage || placeholder;
    if (displayed !== next) displayed.replaceWith(next);
    frame.dataset.previewMode = showFull ? "full" : "layout";
    empty.hidden = !!currentImage;
    view.hidden = !currentImage;
    const dimensions = currentImage
      ? ` · ${currentImage.naturalWidth} × ${currentImage.naturalHeight} px`
      : "";
    caption.textContent =
      (showFull
        ? "Gespeichertes Bild"
        : "Mittiger Ausschnitt auf der Startseite") +
      dimensions +
      ".";
  }
  function resizePreview() {
    if (!settings.open) return;
    const area = dialog
        .querySelector(".start-home-image")
        ?.getBoundingClientRect(),
      ratio = area?.width && area.height ? area.width / area.height : 1.5;
    frame.style.setProperty("--start-preview-ratio", String(ratio));
    frame.style.setProperty("--start-preview-window-width", `${ratio * 172}px`);
  }
  function message(text = "", error = false) {
    status.textContent = text;
    status.classList.toggle("is-error", error);
    status.setAttribute("role", error ? "alert" : "status");
    notice.hidden = !error;
    notice.textContent = error ? text : "";
  }
  function release() {
    dialog.style.removeProperty("--studio-start-image");
    dialog.classList.remove("has-start-image");
    if (currentImage) {
      URL.revokeObjectURL(currentImage.src);
      if (currentImage.isConnected) currentImage.replaceWith(placeholder);
      currentImage = null;
    }
    showPreview();
  }
  async function refresh(force = false) {
    if (!dialog.open && !settings.open) {
      generation++;
      loaded = loading = false;
      release();
      return;
    }
    resizePreview();
    // Keep the same decoded image while moving between start and settings.
    if (!force && (loaded || loading)) {
      showPreview();
      return;
    }
    const token = ++generation;
    loading = true;
    const finishLoading = MKWUIControls.loading(frame);
    try {
      const blob = await MKWSetupStore.background();
      if (token !== generation || (!dialog.open && !settings.open)) return;
      available = !!blob;
      controls();
      if (!blob) {
        loaded = true;
        release();
        return;
      }
      const url = URL.createObjectURL(blob);
      // Decode independently. A stale request cannot overwrite the shown image.
      const decoded = new Image();
      decoded.src = url;
      try {
        await decoded.decode();
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      }
      if (token !== generation || (!dialog.open && !settings.open)) {
        URL.revokeObjectURL(url);
        return;
      }
      const previous = currentImage;
      decoded.id = placeholder.id;
      decoded.alt = "";
      currentImage = decoded;
      loaded = true;
      showPreview();
      dialog.style.setProperty("--studio-start-image", `url("${url}")`);
      dialog.classList.add("has-start-image");
      resizePreview();
      if (previous) {
        if (previous.isConnected) previous.replaceWith(placeholder);
        URL.revokeObjectURL(previous.src);
      }
    } catch {
      if (token === generation) {
        loaded = false;
        release();
        message(
          "Das Startbild konnte nicht geladen werden. Bitte in den Einstellungen ersetzen oder entfernen.",
          true,
        );
      }
    } finally {
      if (token === generation) loading = false;
      finishLoading();
    }
  }
  async function checked(blob) {
    if (
      !blob ||
      blob.size > maxBytes ||
      !["image/jpeg", "image/png", "image/webp"].includes(blob.type)
    )
      throw Error("Das Startbild ist ungültig oder grösser als 2 MB.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(blob);
      if (
        !bitmap.width ||
        !bitmap.height ||
        Math.max(bitmap.width, bitmap.height) > 2560
      )
        throw Error();
    } catch {
      throw Error("Das Startbild kann nicht gelesen werden oder ist zu gross.");
    } finally {
      bitmap?.close();
    }
    return blob;
  }
  async function optimise(input) {
    if (
      !input ||
      input.size > 32 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(input.type)
    )
      throw Error("Bitte ein JPG-, PNG- oder WebP-Bild bis 32 MB wählen.");
    let bitmap, canvas;
    try {
      bitmap = await createImageBitmap(input);
      if (
        !bitmap.width ||
        !bitmap.height ||
        bitmap.width * bitmap.height > 64000000
      )
        throw Error(
          "Das Bild ist zu gross. Bitte eine kleinere Version wählen.",
        );
      const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
      canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.7, 0.5]) {
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (blob && blob.size <= maxBytes) return blob;
      }
      throw Error("Das Bild konnte nicht ausreichend verkleinert werden.");
    } finally {
      bitmap?.close();
      if (canvas) canvas.width = canvas.height = 0;
    }
  }
  async function edit(input) {
    if (working || locks) return;
    const restoreChooser =
      document.activeElement === choose || document.activeElement === remove;
    working = true;
    const finishLoading = MKWUIControls.loading("#startBackgroundStatus");
    controls();
    message(input ? "Bild wird vorbereitet …" : "Startbild wird entfernt …");
    mutation = (async () => {
      const blob = input ? await optimise(input) : null;
      await MKWSetupStore.setBackground(blob);
      full.checked = false;
      available = !!blob;
      message(
        input
          ? "Startbild gespeichert."
          : "Standardhintergrund wiederhergestellt.",
      );
      await refresh(true);
    })()
      .catch((error) =>
        message("Startbild nicht gespeichert: " + error.message, true),
      )
      .finally(() => {
        finishLoading();
        working = false;
        controls();
        if (
          restoreChooser &&
          settings.open &&
          [document.body, settings].includes(document.activeElement)
        )
          choose.focus();
      });
    await mutation;
  }
  full.onchange = showPreview;
  window.addEventListener("resize", resizePreview, { passive: true });
  choose.onclick = () => file.click();
  remove.onclick = () => edit(null);
  file.onchange = () => {
    const image = file.files[0];
    file.value = "";
    if (image) edit(image);
  };
  document.querySelector("#startSettings").onclick = () => {
    document.querySelector("#settings").onclick();
  };
  const observer = new MutationObserver(() => {
    void refresh();
  });
  observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  observer.observe(settings, { attributes: true, attributeFilter: ["open"] });
  async function readPortable(items) {
    if (!items?.length) return null;
    return checked(await (await fetch(items[0].data)).blob());
  }
  return Object.freeze({
    shortcut,
    refresh,
    settled: () => mutation,
    pause: () => {
      locks++;
      controls();
      return () => {
        locks--;
        controls();
      };
    },
    capture: async () => {
      await mutation;
      const blob = await MKWSetupStore.background();
      return blob
        ? [
            {
              id: "start-background",
              name: "Startbild",
              data: await dataURL(blob),
            },
          ]
        : [];
    },
    validate: async (items) => {
      if (items !== undefined) await readPortable(items);
    },
    replace: async (items) => {
      // Older setups without this optional field preserve device personalisation.
      if (items !== undefined)
        await MKWSetupStore.setBackground(await readPortable(items));
    },
  });
})();
