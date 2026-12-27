import { prepareImage } from './image-input.mjs';
(() => {
  "use strict";
  let pendingImages = 0,
    previewObserver;
  function signatureStatus(message) {
    $("status").textContent = message;
    $("status").dataset.error = "false";
  }
  function fitPreview() {
    const frame = document.getElementById("preview"),
      target = frame.contentDocument?.getElementById("signature");
    if (target) {
      const height = Math.max(
        1,
        Math.ceil(target.getBoundingClientRect().height),
      );
      if (frame.style.height !== height + "px")
        frame.style.height = height + "px";
    }
  }

  const $ = (id) => document.getElementById(id);
  let banner = "",
    logo =
      "data:image/png;base64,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";
  let ratio = 7 / 3;
  const links = [
    [
      "Newsletter",
      "mailto:info@musikkollegium.ch?subject=Anmeldung%20Newsletter%20Musikkollegium%20Winterthur",
    ],
    ["Instagram", "https://www.instagram.com/musikkollegiumwinterthur/"],
    ["Facebook", "https://www.facebook.com/Musikkollegium"],
    ["YouTube", "https://www.youtube.com/channel/UCRopbvsfTrS5iDAdm_oYh9A"],
    ["Spotify", "https://open.spotify.com/artist/2kreNk7CyXhA7JtJAfTpgu"],
  ];
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  function geturl(id) {
    const raw = $(id).value.trim();
    try {
      if (/[\u0000-\u001f\u007f]/.test(raw)) return "";
      const url = new URL(raw);
      if (url.protocol === "https:") return raw;
      if (
        id === "s0" &&
        url.protocol === "mailto:" &&
        !url.hash &&
        /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.pathname) &&
        [...url.searchParams].every(
          ([key, value]) =>
            key === "subject" && !/[\u0000-\u001f\u007f]/.test(value),
        )
      )
        return raw;
    } catch {
      // An incomplete field stays invalid until the user corrects it.
    }
    return "";
  }
  links.forEach(([name, url], i) => {
    let l = document.createElement("label");
    l.textContent = name;
    l.htmlFor = "s" + i;
    let inp = document.createElement("input");
    inp.type = "url";
    inp.id = "s" + i;
    inp.value = url;
    inp.addEventListener("input", render);
    $("social").append(l, inp);
  });
  const personalDefaults = {
    personName: "",
    position: "",
    season: "",
    greetingName: "",
    phoneCount: "1",
    phone0: "",
    phone1: "",
    phone2: "",
    label0: "Office",
    label1: "Mobile",
    label2: "Direkt",
  };
  for (let i = 0; i < 3; i++) {
    let row = document.createElement("div");
    row.className = "phoneRow";
    row.id = "phoneRow" + i;
    row.innerHTML = `<div class="phoneLabel" id="phoneLabel${i}"><label for="label${i}">Beschriftung ${i + 1}</label><input id="label${i}" type="text"></div><div><label for="phone${i}">Telefonnummer ${i + 1}</label><input id="phone${i}" type="tel" placeholder="+41 …"></div>`;
    $("phoneFields").append(row);
  }
  const personalIds = Object.keys(personalDefaults),
    personalStorageKey = "mkw-signature-person-v3";
  function privacyStatus(message, error = false) {
    const target = $("privacyStatus");
    if (target.textContent !== message) target.textContent = message;
    target.dataset.error = String(error);
  }
  let saved = {};
  try {
    const stored = localStorage.getItem(personalStorageKey);
    if (stored !== null) {
      saved = JSON.parse(stored);
      if (!saved || typeof saved !== "object" || Array.isArray(saved))
        throw Error("Invalid stored personal details");
      privacyStatus("Lokal im Browser gespeichert – keine Datenweitergabe.");
    } else privacyStatus("Noch keine persönlichen Angaben gespeichert.");
  } catch {
    saved = {};
    privacyStatus(
      "Gespeicherte Angaben konnten nicht gelesen werden. Du kannst sie unten löschen oder neu eingeben.",
      true,
    );
  }
  for (const id of personalIds)
    $(id).value =
      typeof saved[id] === "string" ? saved[id] : personalDefaults[id];
  if (!["1", "2", "3"].includes($("phoneCount").value))
    $("phoneCount").value = "1";
  function syncPerson() {
    let n = Number($("phoneCount").value);
    for (let i = 0; i < 3; i++) {
      $("phoneRow" + i).hidden = i >= n;
      $("phoneRow" + i).classList.toggle("single", n === 1);
      $("phoneLabel" + i).hidden = n === 1;
    }
  }
  function persistPerson() {
    try {
      localStorage.setItem(
        personalStorageKey,
        JSON.stringify(
          Object.fromEntries(personalIds.map((id) => [id, $(id).value])),
        ),
      );
      privacyStatus("Lokal im Browser gespeichert – keine Datenweitergabe.");
    } catch {
      privacyStatus(
        "Lokales Speichern nicht möglich. Deine Angaben bleiben nur auf dieser geöffneten Seite erhalten.",
        true,
      );
    }
  }
  function personChanged() {
    syncPerson();
    persistPerson();
    render();
  }
  for (const id of personalIds) $(id).addEventListener("input", personChanged);
  function clearPersonalFields() {
    saved = {};
    for (const id of personalIds) $(id).value = personalDefaults[id];
    syncPerson();
    render();
    privacyStatus("Gespeicherte persönliche Angaben gelöscht.");
  }
  window.addEventListener("storage", (event) => {
    if (
      (event.key === personalStorageKey || event.key === null) &&
      event.newValue === null
    )
      clearPersonalFields();
  });
  $("resetPerson").onclick = () => {
    try {
      localStorage.removeItem(personalStorageKey);
    } catch {
      privacyStatus(
        "Die gespeicherten Angaben konnten nicht gelöscht werden. Bitte entferne die Websitedaten in den Browser-Einstellungen.",
        true,
      );
      return;
    }
    clearPersonalFields();
  };
  syncPerson();
  function phoneEntries() {
    return Array.from({ length: Number($("phoneCount").value) }, (_, i) => ({
      number: $("phone" + i).value.trim(),
      label: $("label" + i).value.trim(),
    })).filter((p) => p.number);
  }
  function phoneHTML() {
    let entries = phoneEntries();
    return entries
      .map((p) => {
        let num = p.number.replace(/[^0-9+]/g, "");
        return (
          esc(entries.length > 1 ? p.label : "Office") +
          " " +
          a("tel:" + num, esc(p.number), "#954f72")
        );
      })
      .join("<br>");
  }
  function personValid() {
    let n = Number($("phoneCount").value);
    return (
      $("personName").value.trim() &&
      $("position").value.trim() &&
      Array.from({ length: n }, (_, i) => {
        let p = $("phone" + i).value.trim();
        return (
          p.replace(/\D/g, "").length >= 3 &&
          (n === 1 || $("label" + i).value.trim())
        );
      }).every(Boolean)
    );
  }
  const font = "font-family:Arial,Helvetica,sans-serif;color:#111111;";
  const signatureWidth = 480;
  $("preview").width = signatureWidth;
  $("signatureSize").textContent = signatureWidth + " px";
  const website = "https://www.musikkollegium.ch/";
  const a = (url, text, colour = "#0563c1") =>
    `<a href="${esc(url)}" style="color:${colour};text-decoration:underline;">${text}</a>`;
  const wrapStyle = "overflow-wrap:anywhere;word-wrap:break-word;",
    greetingStyle = `${font}font-size:12pt;line-height:15pt;${wrapStyle}`,
    rowStyle = `${font}font-size:10pt;line-height:13pt;${wrapStyle}`;
  const tableStart = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${signatureWidth}" style="width:${signatureWidth}px;max-width:100%;table-layout:fixed;border-collapse:collapse;${rowStyle}background-color:#ffffff;">`;
  function signatureRows({ localPreview = false } = {}) {
    const url = geturl("url"),
      b = (localPreview ? "" : geturl("hosted")) || banner,
      l = (localPreview ? "" : geturl("logoUrl")) || logo,
      name = $("personName").value.trim(),
      position = $("position").value.trim(),
      season = $("season").value.trim(),
      greetingName = $("greetingName").value.trim(),
      contact = [name, position].filter(Boolean).map(esc).join(" | "),
      phone = phoneHTML(),
      socialUrls = links.map(([, fallback], i) => geturl("s" + i) || fallback),
      social = (index, label = links[index][0]) => a(socialUrls[index], label);
    return [
      {
        key: "greeting",
        values: [greetingName],
        visible: Boolean(greetingName),
        html: () =>
          greetingName
            ? `<tr><td style="${greetingStyle}padding:0 0 16px;">Liebe Grüsse<br>${esc(greetingName)}</td></tr>`
            : "",
      },
      {
        key: "logo",
        values: [l],
        visible: true,
        html: () =>
          `<tr><td style="padding:0 0 14px;">${a(website, `<img src="${esc(l)}" width="160" alt="Musikkollegium Winterthur" style="display:block;width:160px;height:auto;border:0;">`)}</td></tr>`,
      },
      {
        key: "contact",
        values: [contact, season, phone],
        visible: true,
        html: () =>
          `<tr><td style="${rowStyle}padding:0 0 18px;">${contact}${season ? " (" + esc(season) + ")" : ""}${contact || season ? "<br>" : ""}Rychenbergstrasse 94 | CH-8400 Winterthur<br>${phone ? phone + "<br>" : ""}<strong>${a(website, "www.musikkollegium.ch")}</strong></td></tr>`,
      },
      {
        key: "banner",
        values: [b, url],
        visible: Boolean(b && (url || localPreview)),
        image: true,
        html: () =>
          b && (url || localPreview)
            ? `<tr><td style="padding:0;">${a(url || "#", `<img src="${esc(b)}" width="${signatureWidth}" alt="Aktueller Konzerttipp – Musikkollegium Winterthur" style="display:block;width:${signatureWidth}px;max-width:100%;height:auto;border:0;">`)}</td></tr>`
            : "",
      },
      {
        key: "social",
        values: socialUrls,
        visible: true,
        html: () =>
          `<tr><td style="${rowStyle}padding:4px 0 0;"><strong>Bleiben Sie informiert mit unserem ${social(0)} und<br>folgen Sie uns auf ${social(2)}, ${social(1)}, ${social(3, "Youtube")} und ${social(4)}.</strong></td></tr>`,
      },
    ];
  }
  function signature() {
    // Keep the exact mail-client markup and whitespace used by HTML export.
    return (
      tableStart +
      "\n      " +
      signatureRows()
        .map((row) => row.html())
        .join("\n      ") +
      "\n    </table>"
    );
  }
  let previewTarget, previewBody;
  const previewRows = new Map();
  function updatePreview(target) {
    let layoutChanged = false;
    if (previewTarget !== target || !previewBody?.isConnected) {
      previewTarget = target;
      target.innerHTML = tableStart + "</table>";
      previewBody = target.firstElementChild.createTBody();
      previewRows.clear();
      layoutChanged = true;
    }
    let previous = null;
    for (const row of signatureRows({ localPreview: true })) {
      const old = previewRows.get(row.key);
      if (!row.visible) {
        if (old) {
          old.node.remove();
          previewRows.delete(row.key);
          layoutChanged = true;
        }
        continue;
      }
      if (old && row.values.every((value, i) => value === old.values[i])) {
        previous = old.node;
        continue;
      }
      if (old && row.image && old.values[0] === row.values[0]) {
        // A concert URL edit need not recreate the encoded image.
        old.node.querySelector("a").setAttribute("href", row.values[1] || "#");
        old.values = row.values;
        previous = old.node;
        continue;
      }
      const template = target.ownerDocument.createElement("template");
      template.innerHTML = "<table><tbody>" + row.html() + "</tbody></table>";
      const node = template.content.querySelector("tr");
      if (old) old.node.replaceWith(node);
      else
        previewBody.insertBefore(
          node,
          previous
            ? previous.nextElementSibling
            : previewBody.firstElementChild,
        );
      previewRows.set(row.key, { node, values: row.values });
      previous = node;
      layoutChanged = true;
    }
    if (layoutChanged) fitPreview();
  }
  function fieldError(id, message) {
    const field = $(id);
    let error = $(id + "Error");
    if (!error) {
      error = document.createElement("p");
      error.id = id + "Error";
      error.className = "field-error";
      field.after(error);
      field.setAttribute(
        "aria-describedby",
        [field.getAttribute("aria-describedby"), error.id]
          .filter(Boolean)
          .join(" "),
      );
    }
    error.textContent = message;
    error.hidden = !message;
    field.setAttribute("aria-invalid", String(!!message));
  }
  function render() {
    const needsConcertURL = Boolean(banner || geturl("hosted"));
    const target = $("preview").contentDocument?.getElementById("signature");
    $("url").required = needsConcertURL;
    if (target) {
      updatePreview(target);
    }
    fieldError(
      "personName",
      $("personName").value.trim() ? "" : "Bitte den Namen eingeben.",
    );
    fieldError(
      "position",
      $("position").value.trim() ? "" : "Bitte die Funktion eingeben.",
    );
    for (let i = 0; i < 3; i++) {
      let active = i < Number($("phoneCount").value);
      fieldError(
        "phone" + i,
        active && $("phone" + i).value.replace(/\D/g, "").length < 3
          ? "Bitte eine gültige Telefonnummer eingeben."
          : "",
      );
      fieldError(
        "label" + i,
        active &&
          Number($("phoneCount").value) > 1 &&
          !$("label" + i).value.trim()
          ? "Bitte eine Bezeichnung eingeben."
          : "",
      );
    }
    for (const id of [
      "url",
      "hosted",
      "logoUrl",
      ...links.map((_, i) => "s" + i),
    ]) {
      let value = $(id).value.trim(),
        required = (id === "url" && needsConcertURL) || id.startsWith("s");
      fieldError(
        id,
        (required && !value) || (value && !geturl(id))
          ? id === "s0"
            ? "Bitte eine HTTPS-Adresse oder einen gültigen E-Mail-Link eingeben."
            : "Bitte eine vollständige HTTPS-Adresse eingeben."
          : "",
      );
    }
    const invalid =
      !personValid() ||
      (needsConcertURL && !geturl("url")) ||
      ($("url").value.trim() && !geturl("url")) ||
      ["hosted", "logoUrl"].some((id) => $(id).value.trim() && !geturl(id)) ||
      links.some((_, i) => !geturl("s" + i));
    for (const id of ["copy", "manual", "save"])
      $(id).disabled = invalid || pendingImages > 0 || !target;
    $("remotePreviewNotice").hidden = !(geturl("hosted") || geturl("logoUrl"));
    $("personSummary").textContent =
      $("personName").value.trim() || "Bitte ergänzen";
  }
  // Each slot keeps at most one decoder plus its newest queued selection.
  // A superseded result never changes the current image or any link.
  const imageSlots = {banner:{latest:null,running:null,queued:null},logo:{latest:null,running:null,queued:null}};
  function syncImageBusy() {
    pendingImages = Object.values(imageSlots).filter(slot => slot.latest).length;
    $("drop").setAttribute("aria-busy", String(pendingImages > 0));
    render();
  }
  function cancelImage(slot) {
    if (slot.latest) {
      slot.latest.controller.abort();
      slot.latest.resolve(false);
      slot.latest = null;
    }
    slot.queued = null;
  }
  $("url").addEventListener("input", render);
  for (const [id, slot] of [["hosted",imageSlots.banner],["logoUrl",imageSlots.logo]]) {
    $(id).addEventListener("input", () => { cancelImage(slot); syncImageBusy(); });
  }
  function commitImage(job, {data,width,height}) {
    if (job.isLogo) {
      logo = data;
      $("logoUrl").value = "";
    } else {
      banner = data;
      ratio = width / height;
      $("hosted").value = "";
      $("info").textContent = job.file.name+" – "+width+" × "+height+" px"+
        (Math.abs(ratio - 7 / 3) > 0.15 ? " (abweichendes Seitenverhältnis)" : "");
    }
    const hasConcertURL = Boolean(geturl("url"));
    if (job.designer) {
      signatureStatus(hasConcertURL
        ? "Neuer Konzertbanner übernommen. Konzert-URL beibehalten."
        : "Neuer Konzertbanner übernommen. Bitte die Konzert-URL eintragen.");
      if (!hasConcertURL) $("url").focus({preventScroll:true});
    } else signatureStatus(job.isLogo || hasConcertURL
      ? "Bild übernommen."
      : "Bild übernommen. Bitte die Konzert-URL eintragen.");
  }
  async function drainImage(slot) {
    if (slot.running || !slot.queued) return;
    const job = slot.queued;
    slot.queued = null; slot.running = job;
    let ok = false;
    try {
      const result = await prepareImage(job.file, {isLogo:job.isLogo,designer:job.designer,signal:job.controller.signal});
      if (slot.latest !== job || job.controller.signal.aborted) return;
      commitImage(job,result); ok = true;
    } catch (error) {
      if (slot.latest === job && !job.controller.signal.aborted) {
        signatureStatus(error?.message || "Das Bild konnte nicht gelesen werden.");
        $("status").dataset.error = "true";
      }
    } finally {
      if (slot.latest === job) slot.latest = null;
      slot.running = null; job.resolve(ok); syncImageBusy();
      void drainImage(slot);
    }
  }
  function load(file, isLogo = false, designer = false) {
    if (!file) return Promise.resolve(false);
    const slot = isLogo ? imageSlots.logo : imageSlots.banner;
    cancelImage(slot);
    return new Promise(resolve=>{
      const job = {file,isLogo,designer,controller:new AbortController(),resolve};
      slot.latest = slot.queued = job; syncImageBusy();
      void drainImage(slot);
    });
  }
  let bannerChannel;
  $("designBanner").onclick = () => {
    if (typeof BroadcastChannel !== "function" || !crypto.randomUUID) {
      window.open("../studio/?vorlage=e-mail-signatur", "_blank", "noopener");
      signatureStatus(
        "Bitte das Bild im Designer herunterladen und hier hochladen.",
      );
      return;
    }
    bannerChannel?.close();
    if (imageSlots.banner.latest?.designer) { cancelImage(imageSlots.banner); syncImageBusy(); }
    const token = crypto.randomUUID();
    const channel = (bannerChannel = new BroadcastChannel(
      "mkw-banner:" + token,
    ));
    channel.onmessage = async ({ data }) => {
      if (
        bannerChannel !== channel ||
        data?.kind !== "banner" ||
        typeof data.id !== "string" ||
        !(data.blob instanceof Blob) ||
        data.blob.type !== "image/jpeg" ||
        !data.blob.size ||
        data.blob.size > 2 * 1024 * 1024
      )
        return;
      const ok = await load(
        new File([data.blob], "Konzertbanner.jpg", {type:data.blob.type}),
        false, true,
      );
      if (bannerChannel !== channel) return;
      try { channel.postMessage({kind:"result",id:data.id,ok,hasConcertURL:ok && Boolean(geturl("url"))}); }
      catch {} // The originating designer may already have been closed.

    };
    window.open(
      "../studio/?vorlage=e-mail-signatur#" + token,
      "_blank",
      "noopener",
    );
  };
  $("file").onchange = (e) => load(e.target.files[0]);
  $("logoFile").onchange = (e) => load(e.target.files[0], true);
  $("drop").ondragover = (e) => {
    e.preventDefault();
    $("drop").classList.add("over");
  };
  $("drop").ondragleave = () => $("drop").classList.remove("over");
  $("drop").ondrop = (e) => {
    e.preventDefault();
    $("drop").classList.remove("over");
    load(e.dataTransfer.files[0]);
  };
  function select() {
    const doc = $("preview").contentDocument,
      target = doc?.getElementById("signature");
    if (!target) return null;
    let r = doc.createRange();
    r.selectNodeContents(target);
    let selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(r);
    $("preview").contentWindow.focus();
    return doc;
  }
  function plain() {
    return (
      ($("preview").contentDocument?.getElementById("signature")?.innerText ||
        "") +
      "\n\n" +
      links
        .map(([name, url], i) => `${name}: ${geturl("s" + i) || url}`)
        .join("\n")
    );
  }
  function fallback() {
    const field = document.createElement("textarea"),
      active = document.activeElement;
    field.value = plain();
    field.tabIndex = -1;
    field.setAttribute("aria-label", "Signaturkopie");
    Object.assign(field.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "1px",
      height: "1px",
      opacity: "0",
      pointerEvents: "none",
    });
    const copy = (event) => {
      if (!event.clipboardData) return;
      event.clipboardData.setData("text/html", signature());
      event.clipboardData.setData("text/plain", field.value);
      event.preventDefault();
    };
    document.body.append(field);
    document.addEventListener("copy", copy);
    try {
      field.focus({ preventScroll: true });
      field.select();
      const ok = document.execCommand("copy");
      if (ok) $("preview").contentDocument?.getSelection()?.removeAllRanges();
      return ok;
    } finally {
      document.removeEventListener("copy", copy);
      field.remove();
      active?.focus({ preventScroll: true });
    }
  }
  $("copy").onclick = async () => {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([signature()], { type: "text/html" }),
            "text/plain": new Blob([plain()], { type: "text/plain" }),
          }),
        ]);
      } else if (!fallback()) throw Error();
      signatureStatus("Signatur kopiert – jetzt in Outlook einfügen.");
    } catch {
      try {
        if (fallback()) {
          signatureStatus("Signatur kopiert – jetzt in Outlook einfügen.");
          return;
        }
      } catch {}
      select();
      signatureStatus("Signatur markiert. Bitte ⌘C / Ctrl+C drücken.");
    }
  };
  $("manual").onclick = () => {
    if (!personValid()) {
      signatureStatus(
        "Bitte persönliche Angaben und Telefonnummern vollständig ausfüllen.",
      );
      return;
    }
    select();
    signatureStatus("Signatur markiert. Bitte ⌘C / Ctrl+C drücken.");
  };
  $("save").onclick = () => {
    if (!personValid()) {
      signatureStatus(
        "Bitte persönliche Angaben und Telefonnummern vollständig ausfüllen.",
      );
      return;
    }
    let u = URL.createObjectURL(
      new Blob(['<!doctype html><meta charset="utf-8">' + signature()], {
        type: "text/html",
      }),
    );
    let a = document.createElement("a");
    a.href = u;
    a.download = "MKW-Signatur.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  render();
  function preventPreviewNavigation(event) {
    if (event.target.closest("a")) event.preventDefault();
  }
  function connectPreview() {
    const doc = $("preview").contentDocument,
      target = doc?.getElementById("signature");
    if (!target) return;
    previewObserver?.disconnect();
    previewObserver = new ResizeObserver(fitPreview);
    previewObserver.observe(target);
    doc.addEventListener("click", preventPreviewNavigation);
    render();
  }
  $("preview").addEventListener("load", connectPreview);
  const previewScroll = $("previewScroll");
  previewScroll.addEventListener("keydown", (event) => {
    if (
      event.target !== previewScroll ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      previewScroll.scrollWidth <= previewScroll.clientWidth ||
      !["ArrowLeft", "ArrowRight"].includes(event.key)
    )
      return;
    event.preventDefault();
    previewScroll.scrollLeft += event.key === "ArrowRight" ? 40 : -40;
  });
  connectPreview();
  $("openHelp").onclick = () => $("helpDialog").showModal();
  $("closeHelp").onclick = () => $("helpDialog").close();
  $("helpDialog").addEventListener("close", () =>
    $("openHelp").focus({ preventScroll: true }),
  );
  window.addEventListener("pagehide", () => { previewObserver?.disconnect(); for(const slot of Object.values(imageSlots))cancelImage(slot); });
  window.addEventListener("pageshow", (event) => { if(event.persisted){connectPreview();syncImageBusy();} });
})();
