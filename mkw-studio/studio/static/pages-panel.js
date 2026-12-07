(function (root) {
  "use strict";
  const collapsed = new Set();
  function mount(host, api) {
    const { c, selected, rowId } = api,
      box = host.querySelector("#spreadPages"),
      s = c.pageStructure;
    box.setAttribute("role", "tree");
    box.setAttribute("aria-label", "Reihen und Slides");
    let focused = api.focused || [...selected][0] || s.artboardInfo[0]?.id,
      drag = null,
      moving = null,
      disposed = false,
      rendered = false,
      dropTarget = null;
    const groups = s.groups.map((ids, i) => ({ ids, info: s.artboardInfo[i] })),
      byBoard = new Map(groups.map((group) => [group.info.id, group])),
      pages = new Map(
        c.artboards.map((frame, index) => [frame.id, { frame, index }]),
      );
    const boardLabel = (g) =>
      /^Artboard \d+$/.test(g.info.name)
        ? g.info.name.replace("Artboard", "Reihe")
        : g.info.name;
    const slideNumber = (id) => s.startNumber + pages.get(id).index;
    for (const id of collapsed) if (!byBoard.has(id)) collapsed.delete(id);
    const closedWithFocus = groups.find(
      (g) => collapsed.has(g.info.id) && g.ids.includes(focused),
    );
    if (closedWithFocus) focused = closedWithFocus.info.id;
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
        const value = String(
          selected.has(row.dataset.page) && !api.boardSelected(),
        );
        if (row.getAttribute("aria-selected") !== value)
          row.setAttribute("aria-selected", value);
        row.classList.toggle("active-descendant", focused === row.dataset.page);
        const current = api.currentPage() === row.dataset.page;
        if (current) row.setAttribute("aria-current", "page");
        else row.removeAttribute("aria-current");
        const menu = row.querySelector(".pages-thumb-menu");
        menu.hidden = !current && focused !== row.dataset.page;
        row.querySelector(".pages-selection-mark").hidden = value !== "true";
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
      if (!selected.has(id) || api.boardSelected())
        api.choose(id, keyboard ? {} : event, false);
      focused = id;
      state();
      const trigger = node.querySelector(".pages-thumb-menu");
      api.pageMenu(event, id, trigger, false, keyboard ? box : trigger);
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
    function toggle(g, open = collapsed.has(g.info.id)) {
      const key = CSS.escape(g.info.id),
        heading = box.querySelector(`[data-artboard="${key}"]`),
        strip = box.querySelector(`[data-board-row="${key}"] .pages-strip`);
      if (open) collapsed.delete(g.info.id);
      else {
        collapsed.add(g.info.id);
        if (g.ids.includes(focused)) focused = g.info.id;
      }
      heading.setAttribute("aria-expanded", String(open));
      const button = heading.querySelector(".pages-disclosure");
      button.setAttribute("aria-expanded", String(open));
      button.dataset.expanded = String(open);
      button.setAttribute(
        "aria-label",
        `${boardLabel(g)} ${open ? "einklappen" : "aufklappen"}`,
      );
      strip.hidden = !open;
      state();
    }
    const cleanDrop = () => {
      dropTarget?.node?.classList.remove(dropTarget.kind);
      dropTarget = null;
      for (const node of box.querySelectorAll(
        ".drop-join,.drop-before,.drop-after",
      ))
        node.classList.remove("drop-join", "drop-before", "drop-after");
    };
    function targetFor(g, position, copy, sort = true) {
      const ids = new Set(drag.ids);
      const kept = copy ? g.ids : g.ids.filter((id) => !ids.has(id));
      if (copy && c.n + ids.size > api.maxPages) return;
      if (!(drag.detach && !copy) && kept.length + ids.size > 20) return;
      if (!copy && drag.detach && sort)
        return { type: "detach", ids: drag.ids };
      const beforeId = g.ids.slice(position).find((id) => copy || !ids.has(id));
      if (!copy && drag.ids.every((id) => g.ids.includes(id))) {
        const offset = beforeId ? kept.indexOf(beforeId) : kept.length,
          ordered = g.ids.filter((id) => ids.has(id)),
          result = [
            ...kept.slice(0, offset),
            ...ordered,
            ...kept.slice(offset),
          ];
        if (g.ids.every((id, i) => id === result[i])) return;
      }
      return copy
        ? {
            type: "duplicate-to",
            artboardId: g.info.id,
            ids: drag.ids,
            beforeId,
          }
        : { type: "move-to-artboard", id: g.info.id, ids: drag.ids, beforeId };
    }
    function dragOver(e, target) {
      if (!drag) return;
      e.stopPropagation();
      const plan = target(e);
      if (!plan.command) {
        cleanDrop();
        feedback.hidden = true;
        e.dataTransfer.dropEffect = "none";
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = plan.copy ? "copy" : "move";
      reportDrop(e.currentTarget, plan.kind, plan.label, plan.copy);
    }
    function drop(e, target) {
      if (!drag) return;
      e.stopPropagation();
      const { command, copy } = target(e);
      stopDrag();
      if (!command) return;
      e.preventDefault();
      api.commit(
        command,
        copy ? "Slides kopiert und einsortiert." : "Slides verschoben.",
        copy ? true : command.ids[0],
      );
    }
    function draw() {
      if (disposed || !box.isConnected || rendered) return;
      rendered = true;
      box.innerHTML = groups
        .map((g, groupIndex) => {
          const closed = collapsed.has(g.info.id),
            name = api.esc(boardLabel(g)),
            active = g.info.id === rowId;
          return `<div class="pages-artboard" data-board-row="${g.info.id}"><div class="pages-artboard-heading" id="board-option-${g.info.id}" role="treeitem" aria-labelledby="board-name-${g.info.id} board-count-${g.info.id}" aria-expanded="${!closed}" aria-level="1" aria-setsize="${groups.length}" aria-posinset="${groupIndex + 1}" aria-selected="${g.ids.every((id) => selected.has(id))}" ${active ? 'data-active-row=""' : ""} data-artboard="${g.info.id}" aria-owns="board-pages-${g.info.id}"><button type="button" class="pages-disclosure" aria-label="${name} ${closed ? "aufklappen" : "einklappen"}" aria-controls="board-pages-${g.info.id}" aria-expanded="${!closed}" data-expanded="${!closed}">${api.icon("down")}</button><button type="button" class="pages-board-name" id="board-name-${g.info.id}" title="${name}">${name}</button> <span class="pages-board-count" id="board-count-${g.info.id}">${g.ids.length}</span><button type="button" class="pages-board-add" aria-label="Slide zu «${name}» hinzufügen" ${g.ids.length >= 20 || c.n >= api.maxPages ? "disabled" : ""}>${api.icon("plus")}</button><button type="button" class="pages-board-menu" aria-label="Reihenaktionen: ${name}" aria-haspopup="menu">${api.icon("more")}</button></div><div class="pages-strip" id="board-pages-${g.info.id}" role="group" ${closed ? "hidden" : ""} aria-label="Slides in ${name}">${g.ids
            .map((id, j) => {
              const { frame: a, index } = pages.get(id),
                slide = MKWCarouselPolicy.slideInfo(c, index),
                ratio = Math.min(56 / a.w, 64 / a.h),
                number = slideNumber(id),
                title = slide.title === `Slide ${j + 1}` ? "" : slide.title;
              return `<div class="pages-thumb" id="page-option-${id}" data-page="${id}" role="treeitem" aria-label="Slide ${number}${title ? ": " + api.esc(title) : ""}" aria-level="2" aria-posinset="${j + 1}" aria-setsize="${g.ids.length}" aria-selected="${selected.has(id)}" draggable="true"><span class="pages-paper" style="width:${Math.round(a.w * ratio)}px;height:${Math.round(a.h * ratio)}px;background:${a.bg}" aria-hidden="true"><canvas width="1" height="1"></canvas></span><span class="pages-thumb-title" title="Slide ${number}${title ? " · " + api.esc(title) : ""}"><strong>${number}</strong>${title ? " · " + api.esc(title) : ""}</span><span class="pages-selection-mark" aria-hidden="true" hidden>✓</span><button type="button" class="pages-thumb-menu" aria-label="Aktionen für Slide ${number}" aria-haspopup="menu" hidden>${api.icon("more")}</button></div>`;
            })
            .join("")}</div></div>`;
        })
        .join("");
      state();
      for (const row of box.querySelectorAll("[data-board-row]")) {
        const g = byBoard.get(row.dataset.boardRow),
          heading = row.querySelector(".pages-artboard-heading"),
          disclosure = row.querySelector(".pages-disclosure"),
          menu = row.querySelector(".pages-board-menu");
        row.querySelector(".pages-board-add").onclick = (e) => {
          e.stopPropagation();
          api.addPage(g.info);
        };
        heading.onclick = (e) => {
          if (
            !e.target.closest("button") ||
            e.target.closest(".pages-board-name")
          )
            selectBoard(g, e);
        };
        heading.ondblclick = (e) => {
          if (
            !e.target.closest("button") ||
            e.target.closest(".pages-board-name")
          )
            api.renameBoard(g.info);
        };
        disclosure.onclick = (e) => {
          e.stopPropagation();
          toggle(g);
        };
        menu.onclick = () => api.rowMenu(g, menu);
        MKWUIMenu.trigger(menu);
        const target = (e) => {
          const copy = drag.copy || e.altKey;
          return {
            copy,
            command: targetFor(g, g.ids.length, copy, false),
            kind: "drop-join",
            label: `Am Ende von «${boardLabel(g)}» einfügen.`,
          };
        };
        heading.ondragover = (e) => dragOver(e, target);
        heading.ondrop = (e) => drop(e, target);
      }
      for (const node of box.querySelectorAll("[data-page]")) {
        const id = node.dataset.page,
          menu = node.querySelector(".pages-thumb-menu"),
          group = groups.find((g) => g.ids.includes(id));
        menu.onclick = (event) => openPageActions(event, node);
        MKWUIMenu.trigger(menu);
        node.onclick = (e) => {
          if (e.target.closest("input,button")) return;
          e.stopPropagation();
          selectPage(id, e);
        };
        node.ondblclick = (e) => {
          if (!e.target.closest("input,button")) api.renamePage(id);
        };
        node.oncontextmenu = (e) =>
          contextAction(e, () => openPageActions(e, node));
        node.ondragstart = (e) => {
          if (e.target.closest("button,input")) return;
          if (!selected.has(id)) api.choose(id, e, false);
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
            "An der Linie einsortieren oder auf einen Reihenkopf ziehen. Option/Alt erstellt eine Kopie.";
          placeFeedback();
          for (const item of box.querySelectorAll("[data-page]"))
            item.classList.toggle(
              "is-dragging",
              drag.ids.includes(item.dataset.page),
            );
          state();
        };
        const target = (e) => {
          const rect = node.getBoundingClientRect(),
            after = e.clientX >= rect.left + rect.width / 2,
            copy = drag.copy || e.altKey,
            command = targetFor(
              group,
              group.ids.indexOf(id) + Number(after),
              copy,
            );
          return {
            copy,
            command,
            kind: after ? "drop-after" : "drop-before",
            label:
              command?.type === "detach"
                ? "Aus der bisherigen Reihe lösen."
                : `${after ? "Nach" : "Vor"} Slide ${slideNumber(id)} in «${boardLabel(group)}» einfügen.`,
          };
        };
        node.ondragover = (e) => dragOver(e, target);
        node.ondrop = (e) => drop(e, target);
        node.ondragend = stopDrag;
        thumbnails.observe(node.querySelector("canvas"));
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
    const cancelDrag = (e) => {
      if (e.key === "Escape" && drag) {
        stopDrag();
        api.announce("Verschieben abgebrochen.");
      }
    };
    window.addEventListener("keydown", cancelDrag, true);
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
        const g = byBoard.get(focused),
          trigger =
            g &&
            box.querySelector(
              `[data-artboard="${CSS.escape(focused)}"] .pages-board-menu`,
            );
        if (!node && !trigger) return;
        e.preventDefault();
        e.stopPropagation();
        ensure(focused);
        if (node) openPageActions(e, node, true);
        else api.rowMenu(g, trigger, box);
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
      if (!moving && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        if (group) {
          if (e.key === "ArrowLeft") {
            toggle(group, false);
            focused = group.info.id;
          } else {
            toggle(group, true);
            focused = group.ids[0];
          }
          state();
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
      window.removeEventListener("keydown", cancelDrag, true);
      thumbnails.disconnect();
      trash.remove();
      feedback.remove();
    };
  }
  root.MKWPagesPanel = Object.freeze({
    mount,
    reveal: (id) => collapsed.delete(id),
  });
})(globalThis);
