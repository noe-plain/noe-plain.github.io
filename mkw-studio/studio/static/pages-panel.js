(function (root) {
  "use strict";
  const collapsed = new Set();
  function mount(host, api) {
    const { c, selected, rowId } = api,
      box = host.querySelector("#spreadPages"),
      s = c.pageStructure;
    box.setAttribute("role", "tree");
    box.setAttribute("aria-label", "Seiten und Artboards");
    let focused = api.focused || [...selected][0] || s.artboardInfo[0]?.id,
      drag = null,
      moving = null,
      disposed = false,
      renderKey = null,
      dropTarget = null;
    const groups = s.groups.map((ids, i) => ({ ids, info: s.artboardInfo[i] })),
      byBoard = new Map(groups.map((group) => [group.info.id, group])),
      pages = new Map(
        c.artboards.map((frame, index) => [frame.id, { frame, index }]),
      );
    for (const id of collapsed) if (!byBoard.has(id)) collapsed.delete(id);
    const trash = document.createElement("button");
    trash.className = "pages-drop-delete";
    trash.hidden = true;
    trash.textContent = "Hier ablegen, um ausgewählte Seiten zu löschen";
    const feedback = document.createElement("p");
    feedback.className = "pages-drag-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.hidden = true;
    box.after(feedback, trash);
    const placeFeedback = () => {
      const r = box.getBoundingClientRect(),
        panel = box.closest("#carouselProperties").getBoundingClientRect();
      feedback.style.left = `${r.left + 8}px`;
      feedback.style.width = `${Math.max(0, r.width - 16)}px`;
      feedback.style.top = `${Math.max(r.top, Math.min(r.bottom, panel.bottom) - feedback.offsetHeight - 8)}px`;
    };
    const reportDrop = (node, kind, message, copy = false) => {
      if (
        dropTarget?.node === node &&
        dropTarget.kind === kind &&
        dropTarget.message === message &&
        dropTarget.copy === copy
      )
        return;
      cleanDrop();
      dropTarget = { node, kind, message, copy };
      node.classList.add(kind);
      feedback.hidden = false;
      feedback.textContent = (copy ? "Kopie: " : "") + message;
      placeFeedback();
    };
    const stopDrag = () => {
      drag = null;
      trash.hidden = true;
      feedback.hidden = true;
      for (const node of box.querySelectorAll(".is-dragging"))
        node.classList.remove("is-dragging");
      cleanDrop();
    };
    trash.onclick = () => api.remove();
    trash.ondragover = (e) => {
      if (drag) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        reportDrop(
          trash,
          "drop-join",
          "Ausgewählte Seiten löschen – danach Inhalt behalten oder löschen wählen.",
        );
      }
    };
    trash.ondragleave = () => cleanDrop();
    trash.ondrop = (e) => {
      if (!drag) return;
      e.preventDefault();
      stopDrag();
      api.remove();
    };

    const scroll = box.closest("#carouselProperties");
    const thumbnails = new IntersectionObserver(
      (entries) => {
        if (disposed || !box.isConnected) return;
        for (const { isIntersecting, target: canvas } of entries) {
          if (!isIntersecting || !box.contains(canvas)) continue;
          const node = canvas.closest("[data-page]");
          if (!node) continue;
          thumbnails.unobserve(canvas);
          api.preview(
            node.dataset.page,
            canvas,
            () => !disposed && box.contains(canvas) && canvas.isConnected,
          );
        }
      },
      { root: scroll, rootMargin: "300px 0px" },
    );
    function state() {
      for (const row of box.querySelectorAll("[data-page]")) {
        const value = String(selected.has(row.dataset.page));
        if (row.getAttribute("aria-selected") !== value)
          row.setAttribute("aria-selected", value);
        row.classList.toggle("active-descendant", focused === row.dataset.page);
      }
      for (const row of box.querySelectorAll("[data-artboard]")) {
        const g = byBoard.get(row.dataset.artboard);
        const value = String(g.ids.every((id) => selected.has(id)));
        if (row.getAttribute("aria-selected") !== value)
          row.setAttribute("aria-selected", value);
        row.classList.toggle("active-descendant", focused === g.info.id);
      }
      const node =
        box.querySelector(`[data-page="${CSS.escape(focused || "")}"]`) ||
        box.querySelector(`[data-artboard="${CSS.escape(focused || "")}"]`);
      if (node) box.setAttribute("aria-activedescendant", node.id);
      else box.removeAttribute("aria-activedescendant");
      api.actionsState();
    }
    function contextAction(event, run) {
      event.preventDefault();
      event.stopPropagation();
      // Firefox dispatches the context menu before the releasing pointerup.
      // Opening afterwards avoids immediately light-dismissing the popover.
      if (event.buttons)
        window.addEventListener(
          "pointerup",
          () => {
            setTimeout(run, 0);
          },
          { once: true },
        );
      else run();
    }
    function openPageActions(event, node, keyboard = false) {
      if (!node.isConnected) return;
      const id = node.dataset.page;
      if (!selected.has(id)) api.choose(id, keyboard ? {} : event);
      focused = id;
      state();
      api.pageMenu(event, id, node, false, keyboard ? box : undefined);
    }
    function selectPage(id, e) {
      api.choose(id, e);
      focused = id;
      state();
      box.focus({ preventScroll: true });
      api.openPage(id);
    }
    function selectBoard(g, e = {}) {
      if (!e.ctrlKey && !e.metaKey) selected.clear();
      const remove =
        (e.ctrlKey || e.metaKey) && g.ids.every((id) => selected.has(id));
      for (const id of g.ids) remove ? selected.delete(id) : selected.add(id);
      focused = g.info.id;
      state();
      box.focus({ preventScroll: true });
      api.highlightBoard(g.info.id, g.ids);
    }
    function toggle(g) {
      collapsed.has(g.info.id)
        ? collapsed.delete(g.info.id)
        : collapsed.add(g.info.id);
      focused = g.info.id;
      draw();
    }
    const cleanDrop = () => {
      dropTarget?.node?.classList.remove(dropTarget.kind);
      dropTarget = null;
      for (const node of box.querySelectorAll(
        ".drop-join,.drop-before,.drop-after",
      ))
        node.classList.remove("drop-join", "drop-before", "drop-after");
    };
    function draw() {
      if (disposed || !box.isConnected) return;
      if (box.querySelector("input:focus")) return;
      const key = groups
        .map((g) => g.info.id + ":" + collapsed.has(g.info.id))
        .join("|");
      if (key === renderKey) {
        state();
        return;
      }
      renderKey = key;
      thumbnails.disconnect();
      box.innerHTML = groups
        .map((g, groupIndex) => {
          const closed = collapsed.has(g.info.id);
          return `<div class="pages-artboard" data-board-row="${g.info.id}"><div class="pages-artboard-heading" id="board-option-${g.info.id}" role="treeitem" aria-expanded="${!closed}" aria-level="1" aria-setsize="${groups.length}" aria-posinset="${groupIndex + 1}" aria-selected="${g.ids.every((id) => selected.has(id))}" ${g.info.id === rowId ? 'aria-current="true"' : ""} data-artboard="${g.info.id}" ${closed ? "" : `aria-controls="board-pages-${g.info.id}"`}><span class="pages-disclosure" aria-hidden="true" data-expanded="${!closed}">${api.icon("down")}</span><strong class="pages-board-name"><span>Reihe ${groupIndex + 1}</span>${api.esc(g.info.name)}</strong><span class="pages-board-count">${g.ids.length}<span class="visually-hidden"> Seiten</span></span><button class="pages-board-add" aria-label="Seite zu ${api.esc(g.info.name)} hinzufügen" title="Seite in diesem Artboard hinzufügen" ${g.ids.length >= 20 || c.n >= 200 ? "disabled" : ""}>${api.icon("plus")}</button></div>${
            closed
              ? ""
              : `<div class="pages-strip" id="board-pages-${g.info.id}" role="group" tabindex="0" aria-label="Seiten in ${api.esc(g.info.name)}">${g.ids
                  .map((id, j) => {
                    const { frame: a, index } = pages.get(id),
                      slide = MKWCarouselPolicy.slideInfo(c, index),
                      ratio = Math.min(56 / a.w, 64 / a.h);
                    return `<div class="pages-thumb" id="page-option-${id}" data-page="${id}" role="treeitem" aria-level="2" aria-posinset="${j + 1}" aria-setsize="${g.ids.length}" aria-selected="${selected.has(id)}" draggable="true"><span class="pages-paper" style="width:${Math.round(a.w * ratio)}px;height:${Math.round(a.h * ratio)}px;background:${a.bg}" aria-hidden="true"><canvas width="1" height="1"></canvas></span><span class="pages-thumb-title" title="${api.esc(slide.label)} · ${api.esc(a.name)}"><strong>${j + 1}</strong> · ${api.esc(slide.title)}</span><span class="visually-hidden">${a.w} × ${a.h}</span></div>`;
                  })
                  .join("")}</div>`
          }</div>`;
        })
        .join("");
      state();
      for (const row of box.querySelectorAll("[data-board-row]")) {
        const g = byBoard.get(row.dataset.boardRow),
          heading = row.querySelector(".pages-artboard-heading"),
          disclosure = row.querySelector(".pages-disclosure");
        row.querySelector(".pages-board-add").onclick = (e) => {
          e.stopPropagation();
          api.addPage(g.info);
        };
        heading.onclick = (e) => {
          if (!e.target.closest("button")) selectBoard(g, e);
        };
        heading.ondblclick = (e) => {
          if (!e.target.closest("button")) api.renameBoard(g.info);
        };
        disclosure.onclick = (e) => {
          e.stopPropagation();
          toggle(g);
        };
        heading.ondragover = (e) => {
          if (!drag) return;
          e.preventDefault();
          const copy = drag.copy || e.altKey;
          e.dataTransfer.dropEffect = copy ? "copy" : "move";
          reportDrop(
            heading,
            "drop-join",
            `Mit „${g.info.name}“ verbinden.`,
            copy,
          );
        };
        heading.ondrop = (e) => {
          if (!drag) return;
          e.preventDefault();
          const moved = drag.ids,
            copy = drag.copy || e.altKey;
          stopDrag();
          api.commit(
            copy
              ? { type: "duplicate-to", artboardId: g.info.id, ids: moved }
              : { type: "move-to-artboard", id: g.info.id, ids: moved },
            copy
              ? "Seiten in dieses Artboard kopiert."
              : "Seiten in dieses Artboard verschoben.",
          );
        };
      }
      for (const node of box.querySelectorAll("[data-page]")) {
        const id = node.dataset.page;
        node.onclick = (e) => {
          e.stopPropagation();
          selectPage(id, e);
        };
        node.ondblclick = () => api.renamePage(id);
        node.oncontextmenu = (e) =>
          contextAction(e, () => openPageActions(e, node));
        node.ondragstart = (e) => {
          if (!selected.has(id)) api.choose(id, e);
          drag = {
            ids: [...selected],
            copy: e.altKey,
            detach: (e.metaKey || e.ctrlKey) && e.shiftKey,
          };
          e.dataTransfer.setData(
            "application/x-mkw-page",
            JSON.stringify(drag),
          );
          e.dataTransfer.effectAllowed = "copyMove";
          trash.hidden = false;
          feedback.hidden = false;
          feedback.textContent =
            "Am Rand einsortieren · in der Mitte mit dem Artboard verbinden. Option/Alt erstellt eine Kopie.";
          placeFeedback();
          for (const item of box.querySelectorAll("[data-page]"))
            item.classList.toggle(
              "is-dragging",
              drag.ids.includes(item.dataset.page),
            );
          state();
        };
        node.ondragover = (e) => {
          if (!drag) return;
          e.preventDefault();
          e.stopPropagation();
          const r = node.getBoundingClientRect(),
            f = (e.clientX - r.left) / r.width,
            copy = drag.copy || e.altKey,
            index = c.artboards.findIndex((a) => a.id === id),
            group = groups.find((g) => g.ids.includes(id)),
            message = drag.detach
              ? "Aus dem bisherigen Artboard lösen."
              : f < 0.25
                ? `Vor Seite ${s.startNumber + index} einfügen.`
                : f > 0.75
                  ? `Nach Seite ${s.startNumber + index} einfügen.`
                  : `Mit „${group.info.name}“ verbinden.`;
          e.dataTransfer.dropEffect = copy ? "copy" : "move";
          reportDrop(
            node,
            f < 0.25 ? "drop-before" : f > 0.75 ? "drop-after" : "drop-join",
            message,
            copy,
          );
        };
        node.ondrop = (e) => {
          if (!drag) return;
          e.preventDefault();
          e.stopPropagation();
          const r = node.getBoundingClientRect(),
            f = (e.clientX - r.left) / r.width,
            group = groups.find((g) => g.ids.includes(id));
          const copy = drag.copy || e.altKey;
          const targetIndex = group.ids.indexOf(id) + (f > 0.75 ? 1 : 0),
            beforeId =
              f >= 0.25 && f <= 0.75 ? undefined : group.ids[targetIndex];
          const command = copy
            ? {
                type: "duplicate-to",
                ids: drag.ids,
                artboardId: group.info.id,
                beforeId,
              }
            : drag.detach
              ? { type: "detach", ids: drag.ids }
              : {
                  type: "move-to-artboard",
                  id: group.info.id,
                  ids: drag.ids,
                  beforeId,
                };
          stopDrag();
          api.commit(
            command,
            copy ? "Seiten kopiert und einsortiert." : "Seiten verschoben.",
          );
        };
        node.ondragend = stopDrag;
        const canvas = node.querySelector("canvas");
        thumbnails.observe(canvas);
      }
    }
    function ensure(id) {
      const escaped = CSS.escape(id);
      box
        .querySelector(`[data-page="${escaped}"],[data-artboard="${escaped}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    box.ondragleave = (e) => {
      if (drag && !box.contains(e.relatedTarget)) {
        cleanDrop();
        feedback.hidden = true;
      }
    };
    box.onkeydown = (e) => {
      if (
        e.target.closest("button,input") ||
        e.altKey ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() !== "a")
      )
        return;
      if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
        const node = box.querySelector(
          `[data-page="${CSS.escape(focused || "")}"]`,
        );
        if (!node) return;
        e.preventDefault();
        e.stopPropagation();
        ensure(focused);
        openPageActions(e, node, true);
        return;
      }
      if (e.key === "Escape" && !moving) return;
      const keys = [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Home",
        "End",
        " ",
        "Enter",
        "Escape",
        "F2",
        "a",
      ];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const pageIndex = c.artboards.findIndex((a) => a.id === focused),
        group = groups.find(
          (g) => g.info.id === focused || g.ids.includes(focused),
        );
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        selected.clear();
        for (const a of c.artboards) selected.add(a.id);
        state();
        return;
      }
      if (e.key === "Escape") {
        moving = null;
        api.announce("Verschieben abgebrochen.");
        return;
      }
      if (e.key === "F2") {
        group?.info.id === focused
          ? api.renameBoard(group.info)
          : api.renamePage(focused);
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (group) {
          if (e.key === "ArrowLeft") {
            collapsed.add(group.info.id);
            focused = group.info.id;
          } else {
            collapsed.delete(group.info.id);
            focused = group.ids[0];
          }
          draw();
          ensure(focused);
        }
        return;
      }
      if (e.key === " ") {
        if (!selected.size && group)
          for (const id of group.ids) selected.add(id);
        moving = { ids: [...selected], index: Math.max(0, pageIndex) };
        api.announce(
          "Pfeile wählen die Zielposition. Eingabe bestätigt; Escape bricht ab.",
        );
        state();
        return;
      }
      if (e.key === "Enter") {
        if (moving) {
          const v = moving;
          moving = null;
          api.commit(
            { type: "move", ids: v.ids, index: v.index },
            "Seiten verschoben.",
          );
        } else if (pageIndex >= 0) selectPage(focused, e);
        else if (group) selectBoard(group, e);
        return;
      }
      if (moving) {
        moving.index = Math.max(
          0,
          Math.min(
            c.n,
            moving.index +
              (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0),
          ),
        );
        api.announce(`Zielposition ${moving.index + 1}.`);
        return;
      }
      const visibleIds = groups.flatMap((g) =>
          collapsed.has(g.info.id) ? [g.info.id] : [g.info.id, ...g.ids],
        ),
        index = visibleIds.indexOf(focused),
        next =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? visibleIds.length - 1
              : Math.max(
                  0,
                  Math.min(
                    visibleIds.length - 1,
                    index + (e.key === "ArrowUp" ? -1 : 1),
                  ),
                ),
        id = visibleIds[next];
      if (!id) return;
      focused = id;
      ensure(id);
      state();
    };
    draw();
    return () => {
      disposed = true;
      thumbnails.disconnect();
      trash.remove();
      feedback.remove();
    };
  }
  root.MKWPagesPanel = Object.freeze({ mount });
})(globalThis);
