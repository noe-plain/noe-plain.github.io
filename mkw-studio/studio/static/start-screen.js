"use strict";
// Tool-only start artwork. This service never touches a project or its assets.
const MKWStartScreen = (() => {
  const dialog = document.querySelector("#startDialog"),
    settings = document.querySelector("#settingsDialog"),
    card = document.createElement("section"),
    notice = document.createElement("p");
  card.className = "settings-start-background";
  card.innerHTML = `<h3>Startbild</h3>
    <p>Lege fest, welches Motiv auf dem Startscreen sichtbar bleibt.</p>
    <div class="settings-start-background-actions">
      <button id="chooseStartBackground" type="button" aria-describedby="startBackgroundHelp">Bild auswählen</button>
      <button id="removeStartBackground" type="button" disabled>Entfernen</button>
    </div>
    <small id="startBackgroundHelp">JPG, PNG oder WebP bis 32 MB.</small>
    <input id="startBackgroundFile" type="file" accept="image/jpeg,image/png,image/webp" hidden>
    <p id="startBackgroundStatus" role="status"></p>
    <div class="start-image-workspace">
      <section id="startFocus" aria-labelledby="startFocusTitle" hidden>
        <h4 id="startFocusTitle">Fokuspunkt</h4>
        <p>Klicke aufs Motiv oder ziehe das Fadenkreuz.</p>
        <div class="start-focus-map">
          <img id="startFocusImage" alt="" draggable="false">
          <span aria-hidden="true"></span>
        </div>
        <div class="start-focus-ranges">
          <label>Horizontal <input id="startFocusX" type="range" min="0" max="100" value="50"></label>
          <label>Vertikal <input id="startFocusY" type="range" min="0" max="100" value="50"></label>
        </div>
        <button id="startFocusReset" type="button">Auf Mitte zurücksetzen</button>
      </section>
      <section class="start-image-result" aria-labelledby="startPreviewTitle">
        <h4 id="startPreviewTitle">Vorschau</h4>
        <div id="startBackgroundView" role="group" aria-label="Fenstergrösse für die Vorschau" hidden>
          <button type="button" data-start-preview="current" aria-pressed="true">Aktuell</button>
          <button type="button" data-start-preview="wide" aria-label="Breites Fenster" aria-pressed="false">Breit</button>
          <button type="button" data-start-preview="narrow" aria-label="Schmales Fenster" aria-pressed="false">Schmal</button>
        </div>
        <figure class="start-image-figure">
          <div class="start-crop-stage">
            <div class="settings-start-background-preview" data-preview-mode="current">
              <span id="startBackgroundDefault">Standardhintergrund aus deiner Hauptfarbe</span>
              <img id="startBackgroundPreview" alt="" hidden decoding="async">
            </div>
          </div>
          <figcaption id="startBackgroundCaption">Kein eigenes Startbild gewählt.</figcaption>
        </figure>
      </section>
    </div>`;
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
    previewButtons = [...view.querySelectorAll("button")],
    focusPanel = card.querySelector("#startFocus"),
    focusImage = card.querySelector("#startFocusImage"),
    map = focusImage.parentElement,
    focusX = card.querySelector("#startFocusX"),
    focusY = card.querySelector("#startFocusY"),
    focusReset = card.querySelector("#startFocusReset"),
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
  const midpoint = Object.freeze({ x: 50, y: 50 });
  let focal = midpoint,
    focusPointer = null,
    previewMode = "current";
  const maxBytes = 2 * 1024 * 1024;
  function controls() {
    choose.disabled = working || locks > 0;
    remove.disabled = working || locks > 0 || !available;
    choose.textContent = available ? "Bild ersetzen" : "Bild auswählen";
    shortcut.textContent = available ? "Startbild ändern" : "Startbild wählen";
    [focusX, focusY, focusReset].forEach((control) => {
      control.disabled = working || locks > 0 || !available;
    });
  }
  function showPreview() {
    if (!settings.open) return;
    const displayed = frame.querySelector("img"),
      next = currentImage || placeholder;
    if (displayed !== next) displayed.replaceWith(next);
    empty.hidden = !!currentImage;
    view.hidden = !currentImage;
    focusPanel.hidden = !currentImage;
    caption.textContent = currentImage
      ? `Ausschnitt des Startbilds · ${currentImage.naturalWidth} × ${currentImage.naturalHeight} px`
      : "Kein eigenes Startbild gewählt.";
    renderFocus();
  }
  function positionFor(ratio) {
    if (!currentImage || !(ratio > 0)) return "center";
    const imageRatio = currentImage.naturalWidth / currentImage.naturalHeight;
    const align = (scaled, point) => {
      if (scaled <= 1) return 50;
      return Math.max(0, Math.min(100, (scaled * point - 50) / (scaled - 1)));
    };
    return `${align(imageRatio / ratio, focal.x)}% ${align(ratio / imageRatio, focal.y)}%`;
  }
  function renderFocus() {
    const area = dialog
      .querySelector(".start-home-image")
      ?.getBoundingClientRect();
    const ratio =
      area?.width && area.height
        ? area.width / area.height
        : window.innerWidth <= 980
          ? window.innerWidth /
            Math.max(132, Math.min(window.innerHeight * 0.26, 245))
          : window.innerWidth / 2.12 / window.innerHeight;
    const position = positionFor(ratio),
      previewRatio = { current: ratio, wide: 0.95, narrow: 3.2 }[previewMode];
    dialog.style.setProperty("--studio-start-position", position);
    frame.dataset.previewMode = previewMode;
    frame.style.setProperty(
      "--studio-start-position",
      positionFor(previewRatio),
    );
    frame.style.setProperty("--start-preview-ratio", String(previewRatio));
    frame.style.setProperty(
      "--start-preview-window-width",
      `${previewRatio * 164}px`,
    );
    for (const button of previewButtons)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.startPreview === previewMode),
      );
    map.style.setProperty("--focus-x", `${focal.x}%`);
    map.style.setProperty("--focus-y", `${focal.y}%`);
    focusX.value = focal.x;
    focusY.value = focal.y;
    if (settings.open && currentImage) {
      if (focusImage.getAttribute("src") !== currentImage.src)
        focusImage.src = currentImage.src;
    } else {
      focusImage.removeAttribute("src");
    }
  }
  function resizePreview() {
    if (dialog.open || settings.open) renderFocus();
  }
  function saveFocus() {
    const point = { ...focal };
    mutation = mutation
      .then(() => MKWSetupStore.setBackgroundFocus(point))
      .catch((error) =>
        message(
          "Fokuspunkt konnte nicht gespeichert werden: " + error.message,
          true,
        ),
      );
  }
  function setFocus(x, y) {
    const bound = (n) => Math.round(Math.max(0, Math.min(100, n)));
    focal = { x: bound(x), y: bound(y) };
    renderFocus();
  }
  function fromPointer(event) {
    const { left, top, width, height } = focusImage.getBoundingClientRect();
    if (width && height)
      setFocus(
        ((event.clientX - left) / width) * 100,
        ((event.clientY - top) / height) * 100,
      );
  }
  map.onpointerdown = (event) => {
    if (
      event.button !== 0 ||
      focusPointer !== null ||
      focusX.disabled ||
      !currentImage
    )
      return;
    focusPointer = event.pointerId;
    map.setPointerCapture(event.pointerId);
    fromPointer(event);
  };
  map.onpointermove = (event) => {
    if (event.pointerId === focusPointer && !focusX.disabled)
      fromPointer(event);
  };
  map.onpointerup =
    map.onpointercancel =
    map.onlostpointercapture =
      (event) => {
        if (event.pointerId !== focusPointer) return;
        focusPointer = null;
        if (!focusX.disabled) {
          if (event.type === "pointerup") fromPointer(event);
          saveFocus();
        }
      };
  focusX.oninput = focusY.oninput = () =>
    setFocus(+focusX.value, +focusY.value);
  focusX.onchange = focusY.onchange = saveFocus;
  focusReset.onclick = () => {
    setFocus(50, 50);
    saveFocus();
  };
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
      const [blob, point] = await Promise.all([
        MKWSetupStore.background(),
        MKWSetupStore.backgroundFocus(),
      ]);
      if (token !== generation || (!dialog.open && !settings.open)) return;
      available = !!blob;
      focal = point || midpoint;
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
      previewMode = "current";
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
  for (const button of previewButtons)
    button.onclick = () => {
      previewMode = button.dataset.startPreview;
      renderFocus();
    };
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
      const [blob, point] = await Promise.all([
        MKWSetupStore.background(),
        MKWSetupStore.backgroundFocus(),
      ]);
      return blob
        ? [
            {
              id: "start-background",
              name: "Startbild",
              data: await dataURL(blob),
              ...(point ? { focus: point } : {}),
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
        await MKWSetupStore.setBackground(
          await readPortable(items),
          items[0]?.focus,
        );
    },
  });
})();
