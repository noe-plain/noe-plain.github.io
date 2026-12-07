(function (root) {
  "use strict";
  const sessions = new WeakMap();
  const labels = {
    content: "Inhalt",
    style: "Design",
    layout: "Position",
    layers: "Ebenen",
  };
  const offset = 12;
  const isVisible = (target) =>
    target?.isConnected &&
    !target.closest("[hidden]") &&
    target.getClientRects().length > 0;
  const contentTop = (state) =>
    state.scroller.getBoundingClientRect().top +
    state.scroller.clientTop +
    (state.scroller === state.host ? state.header.offsetHeight : 0);
  function updateCurrent(state) {
    const top = contentTop(state) + offset + 2;
    const entries = state.entries.filter(([target]) => isVisible(target));
    let category = entries[0]?.[1];
    for (const [target, group] of entries) {
      if (target.getBoundingClientRect().top > top) break;
      category = group;
    }
    const { scroller } = state,
      max = scroller.scrollHeight - scroller.clientHeight;
    if (max > 1 && max - scroller.scrollTop <= 1)
      category = entries.at(-1)?.[1] ?? category;
    const jump = state.lastJump;
    if (
      jump &&
      Math.abs(scroller.scrollTop - jump.top) <= 1 &&
      isVisible(state.targets.get(jump.category))
    )
      category = jump.category;
    else state.lastJump = null;
    for (const button of state.nav.children) {
      const active = button.dataset.inspectorJump === category;
      if (active && !button.hasAttribute("aria-current"))
        button.setAttribute("aria-current", "true");
      else if (!active && button.hasAttribute("aria-current"))
        button.removeAttribute("aria-current");
    }
  }
  function queueCurrent(state) {
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => {
      state.frame = 0;
      if (state.host.isConnected) updateCurrent(state);
    });
  }
  function reveal(target) {
    const state = sessions.get(target?.closest(".unified-inspector"));
    if (!state || !state.panel.contains(target) || !isVisible(target)) return;
    const { scroller } = state,
      top = contentTop(state),
      bottom =
        scroller.getBoundingClientRect().top +
        scroller.clientTop +
        scroller.clientHeight,
      rect = target.getBoundingClientRect();
    if (rect.top < top - 1) scroller.scrollTop += rect.top - top - offset;
    else if (rect.bottom > bottom + 1)
      scroller.scrollTop +=
        rect.height > bottom - top
          ? rect.top - top - offset
          : rect.bottom - bottom + offset;
  }
  function jump(state, category) {
    const target = state.targets.get(category);
    if (!isVisible(target)) return;
    const scroller = category === "layers" ? state.layers : state.scroller,
      top =
        category === "layers"
          ? scroller.getBoundingClientRect().top
          : contentTop(state);
    scroller.scrollTo({
      top:
        target.getBoundingClientRect().top - top + scroller.scrollTop - offset,
      behavior: "instant",
    });
    if (category !== "layers")
      state.lastJump = { category, top: scroller.scrollTop };
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    queueCurrent(state);
  }
  function present({
    root: host,
    panel,
    title,
    subtitle,
    scope = "",
    icon,
    key,
    layers = null,
  }) {
    if (!host || !panel) return;
    MKWInspectorWidth.context(host);
    let state = sessions.get(host);
    if (!state) {
      const header =
          host.querySelector(".tool-sidebar-heading") ||
          document.createElement("div"),
        heading = header.querySelector("h2") || document.createElement("h2"),
        identity = document.createElement("div"),
        symbol = document.createElement("span"),
        labels = document.createElement("div"),
        description = document.createElement("p"),
        hint = document.createElement("p"),
        nav = document.createElement("nav");
      header.className = "tool-sidebar-heading inspector-header";
      identity.className = "inspector-identity";
      symbol.className = "inspector-symbol";
      labels.className = "inspector-labels";
      description.className = "inspector-subtitle";
      hint.className = "inspector-scope";
      nav.className = "inspector-navigation";
      nav.setAttribute("aria-label", "Zu den Eigenschaften");
      labels.append(heading, description);
      identity.append(symbol, labels);
      header.replaceChildren(identity, hint, nav);
      host.prepend(header);
      host.classList.add("unified-inspector");
      state = {
        header,
        heading,
        symbol,
        description,
        hint,
        nav,
        host,
        panel,
        scroller: host.id === "carouselSidebar" ? panel : host,
        layers,
        targets: new Map(),
        entries: [],
        frame: 0,
        key: null,
      };
      sessions.set(host, state);
      if (layers) MKWInspectorSplit.attach(host, header, panel, layers);
      state.scroller.addEventListener("scroll", () => queueCurrent(state), {
        passive: true,
      });
      panel.addEventListener("toggle", () => queueCurrent(state), true);
      new ResizeObserver(() => queueCurrent(state)).observe(state.scroller);
    }
    for (const [node, value] of [
      [state.heading, title],
      [state.description, subtitle],
      [state.hint, scope],
    ])
      if (node.textContent !== value) node.textContent = value;
    state.heading.title = title;
    state.description.title = subtitle;
    if (state.description.hidden !== !subtitle)
      state.description.hidden = !subtitle;
    if (state.hint.hidden !== !scope) state.hint.hidden = !scope;
    if (state.icon !== icon) {
      state.symbol.innerHTML = icon;
      state.icon = icon;
    }
    const previous = state.key;
    state.key = key;
    state.layers = layers;
    const previousTargets = new Map(state.targets);
    state.targets.clear();
    state.entries = [];
    const anchors = new Map();
    if (!panel.hidden)
      for (const section of panel.querySelectorAll(
        "[data-inspector-section], [data-inspector-anchor]",
      )) {
        if (!isVisible(section)) continue;
        const category =
          section.dataset.inspectorAnchor ?? section.dataset.inspectorSection;
        if (!Object.hasOwn(labels, category) || category === "layers") continue;
        if (section.dataset.inspectorAnchor) {
          if (!anchors.has(category)) anchors.set(category, section);
          state.entries.push([section, category]);
          continue;
        }
        const heading = section.querySelector(":scope > h3,:scope > h4");
        state.entries.push([section, category]);
        if (!state.targets.has(category))
          state.targets.set(
            category,
            isVisible(heading) && !heading.classList.contains("visually-hidden")
              ? heading
              : section,
          );
      }
    for (const [category, target] of anchors)
      state.targets.set(category, target);
    if (layers)
      state.targets.set("layers", layers.querySelector("h3") || layers);
    for (const [category, target] of previousTargets) {
      if (state.targets.get(category) === target) continue;
      target.classList.remove("inspector-jump-target");
      if (target.id === `${host.id}-inspector-${category}`)
        target.removeAttribute("id");
    }
    const categories = Object.keys(labels).filter((category) =>
        state.targets.has(category),
      ),
      signature = categories.join();
    if (state.nav.dataset.groups !== signature) {
      state.nav.dataset.groups = signature;
      state.nav.replaceChildren(
        ...categories.map((category) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = labels[category];
          button.dataset.inspectorJump = category;
          button.onclick = () => jump(state, category);
          return button;
        }),
      );
    }
    for (const button of state.nav.children) {
      const category = button.dataset.inspectorJump,
        target = state.targets.get(category);
      if (!target.id) target.id = `${host.id}-inspector-${category}`;
      target.classList.add("inspector-jump-target");
      if (button.getAttribute("aria-controls") !== target.id)
        button.setAttribute("aria-controls", target.id);
    }
    state.nav.hidden = !state.targets.size;
    panel
      .querySelectorAll(":scope > .carousel-section-heading,:scope > h3")
      .forEach((heading) => {
        if (!heading.classList.contains("inspector-source-heading"))
          heading.classList.add("inspector-source-heading");
      });
    if (previous !== null && previous !== key) {
      state.lastJump = null;
      state.scroller.scrollTop = 0;
    }
    queueCurrent(state);
  }
  root.MKWInspectorUI = { present, reveal };
})(globalThis);
