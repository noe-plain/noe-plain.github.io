"use strict";
const search = document.getElementById("helpSearch"),
  sections = [...document.querySelectorAll("main section")],
  links = [...document.querySelectorAll("#helpChapters a")],
  modeLinks = [...document.querySelectorAll("[data-help-mode]")],
  entryViews = [...document.querySelectorAll(".help-entry[data-help-view]")],
  searchTools = document.getElementById("helpSearchTools"),
  results = document.getElementById("helpResults"),
  clear = document.getElementById("helpSearchClear"),
  intro = document.querySelector("main > .intro"),
  searchTitle = document.getElementById("helpSearchTitle"),
  chapterLinks = new Map(links.map((link) => [link.hash.slice(1), link])),
  normalize = (text) =>
    text
      .toLocaleLowerCase("de")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ß/g, "ss"),
  text = new Map(
    sections.map((section) => [section.id, normalize(section.textContent)]),
  );
const references = [...document.querySelectorAll("main details")],
  referenceText = new Map(
    references.map((element) => [element, normalize(element.textContent)]),
  ),
  referenceState = new Map();
const quick = document.getElementById("helpQuickResults"),
  quickList = quick.querySelector("ol"),
  aliases = [
    ["ruckgangig", "undo"],
    ["zuschneiden", "ausschnitt", "beschnitt"],
    ["textgrosse", "schriftgrosse", "schriftgrad"],
    ["speichern", "sichern"],
    ["jpg", "jpeg"],
    ["tastenkurzel", "kurzbefehl", "shortcut", "tastatur"],
    ["safezone", "schutzzone"],
    ["durchsichtig", "transparent", "transparenz"],
  ],
  stopWords = new Set([
    "wie",
    "ich",
    "kann",
    "ein",
    "eine",
    "einen",
    "den",
    "das",
    "die",
    "der",
    "im",
    "am",
    "auf",
    "und",
    "mit",
    "mein",
    "meine",
    "meinen",
    "mochte",
    "bitte",
  ]),
  queryWords = (value) =>
    normalize(value)
      .split(/[^a-z0-9]+/)
      .filter((word) => word && !stopWords.has(word)),
  wordGroups = (words) =>
    words.map(
      (word) => aliases.find((group) => group.includes(word)) || [word],
    ),
  matchesGroups = (body, groups) =>
    groups.every((group) => group.some((word) => body.includes(word))),
  helpTopics = sections
    .filter((section) => section.dataset.helpView !== "learn")
    .flatMap((section) => {
      const headings = [...section.querySelectorAll("h2,h3,h4")];
      return headings.map((heading, index) => {
        if (!heading.id) {
          const base =
            section.id +
            "-hilfe-" +
            normalize(heading.textContent)
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "");
          let id = base,
            suffix = 1;
          while (document.getElementById(id)) id = base + "-" + suffix++;
          heading.id = id;
        }
        const level = +heading.tagName[1],
          end = headings
            .slice(index + 1)
            .find((next) => +next.tagName[1] <= level),
          range = document.createRange();
        range.setStartAfter(heading);
        if (end) range.setEndBefore(end);
        else range.setEnd(section, section.childNodes.length);
        const body = range.toString().replace(/\s+/g, " ").trim(),
          title = heading.textContent.trim();
        return {
          id: heading.id,
          title,
          heading,
          body,
          normalized: normalize(title + " " + body),
          titleWords: normalize(title),
          chapter: section.querySelector("h2").textContent.trim(),
        };
      });
    });
function renderQuickResults(words, groups) {
  quickList.replaceChildren();
  quick.hidden = !words.length;
  if (!words.length) return;
  const ranked = helpTopics
    .filter((topic) => matchesGroups(topic.normalized, groups))
    .map((topic) => ({
      topic,
      score: groups.reduce(
        (score, group, index) =>
          score +
          (topic.titleWords.includes(words[index])
            ? 12
            : group.some((word) => topic.titleWords.includes(word))
              ? 8
              : 1),
        0,
      ),
    }))
    .sort(
      (a, b) => b.score - a.score || a.topic.body.length - b.topic.body.length,
    )
    .slice(0, 6);
  for (const { topic } of ranked) {
    const row = document.createElement("li"),
      link = document.createElement("a"),
      title = document.createElement("strong"),
      context = document.createElement("span"),
      excerpt = document.createElement("span");
    link.href = "#" + topic.id;
    title.textContent = topic.title;
    context.className = "wiki-search-context";
    context.textContent = topic.chapter;
    const sentences = topic.body.split(/(?<=[.!?])\s+/),
      sentence =
        sentences.find((part) => matchesGroups(normalize(part), groups)) ||
        sentences.find((part) =>
          groups.some((group) =>
            group.some((word) => normalize(part).includes(word)),
          ),
        ) ||
        topic.body;
    excerpt.textContent =
      sentence.length > 190
        ? sentence.slice(0, 187).replace(/\s+\S*$/, "") + " …"
        : sentence;
    link.append(context, title, excerpt);
    row.append(link);
    quickList.append(row);
  }
  if (!ranked.length) quick.hidden = true;
}
function openSearchResult(hash) {
  const heading = document.getElementById(hash.slice(1));
  if (!heading) return;
  search.value = "";
  // Update the fragment and the view together. Native fragment navigation
  // queues a hashchange that may clear the reader's next search.
  if (location.hash !== hash) history.pushState(null, "", hash);
  markSection(hash);
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ behavior: "instant" });
}
search.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing || !search.value) return;
  const link = quickList.querySelector("a");
  if (!link) return;
  event.preventDefault();
  openSearchResult(link.hash);
});
search.hidden = false;
document.getElementById("searchHint").hidden = false;
const findTopic = document.getElementById("helpFindTopic");
findTopic.hidden = false;
findTopic.querySelector("a").addEventListener("click", (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  search.focus();
});
// Keep one search index and one copy of every article. Modes only hide
// content; plain fragment links and the full handbook still work without JS.
const defaultMode = window.self === window.top ? "learn" : "lookup",
  modeFor = (element) => element.dataset.helpView || "lookup";
let mode = defaultMode;
function renderView() {
  const words = queryWords(search.value),
    groups = wordGroups(words),
    searching = words.length > 0;
  intro.hidden = searching;
  searchTitle.hidden = !searching;
  document.body.classList.toggle("wiki-search-active", searching);
  clear.hidden = !search.value;
  searchTools.hidden = mode !== "lookup";
  for (const link of modeLinks) {
    if (link.dataset.helpMode === mode)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const entry of entryViews) entry.hidden = modeFor(entry) !== mode;
  let count = 0;
  for (const section of sections) {
    section.hidden =
      modeFor(section) !== mode ||
      (searching && !matchesGroups(text.get(section.id), groups));
    if (!section.hidden) count++;
    chapterLinks.get(section.id).hidden = section.hidden;
  }
  // Search also reveals matching instructions inside the legacy reference.
  for (const reference of references) {
    if (words.length) {
      if (!referenceState.has(reference))
        referenceState.set(reference, reference.open);
      reference.open = matchesGroups(referenceText.get(reference), groups);
    } else if (referenceState.has(reference)) {
      reference.open = referenceState.get(reference);
      referenceState.delete(reference);
    }
  }
  renderQuickResults(words, groups);
  results.hidden = !words.length;
  results.textContent = count
    ? `${count} ${count === 1 ? "passendes Kapitel" : "passende Kapitel"}`
    : "Keine Treffer. Versuche zum Beispiel «Bild zuschneiden», «Textgrösse» oder «Speichern».";
  scheduleReadingChapter();
}
search.addEventListener("input", () => {
  const enteringSearch = queryWords(search.value).length > 0 && !intro.hidden;
  if (enteringSearch) mode = "lookup";
  renderView();
  if (enteringSearch) window.scrollTo({ top: 0, behavior: "instant" });
});
clear.addEventListener("click", () => {
  search.value = "";
  search.dispatchEvent(new Event("input"));
  search.focus({ preventScroll: true });
});
function markSection(hash = location.hash) {
  const target = document.getElementById(hash.slice(1)),
    section = target?.closest("main section"),
    entry = target?.closest(".help-entry"),
    next =
      section || entry ? modeFor(section || entry) : hash ? mode : defaultMode,
    wasHidden = section?.hidden;
  const changedMode = next !== mode;
  mode = next;
  if (changedMode || wasHidden || entry) search.value = "";
  renderView();
  let reference = target?.closest("details"),
    expanded = false;
  while (reference) {
    expanded ||= !reference.open;
    reference.open = true;
    reference = reference.parentElement.closest("details");
  }
  // When a search result reveals a chapter, the scroll-spy must start
  // at the revealed anchor rather than change the current chapter mid-jump.
  if (entry) window.scrollTo({ top: 0, behavior: "instant" });
  else if (target && (wasHidden || expanded || changedMode))
    target.scrollIntoView({ behavior: "instant" });
  activateChapter(section);
  scheduleReadingChapter();
}
const helpNav = document.getElementById("helpChapters"),
  helpChaptersToggle = document.getElementById("helpChaptersToggle"),
  compactHelp = matchMedia("(max-width: 800px)"),
  helpAside = document.querySelector("aside"),
  readingIndicator = document.createElement("span"),
  reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let readingFrame = 0,
  activeChapter = null,
  compactChaptersOpen = false;
function syncChapterDisclosure() {
  const compact = compactHelp.matches;
  const active = document.activeElement;
  if (compact && helpNav.contains(active)) compactChaptersOpen = true;
  helpChaptersToggle.hidden = !compact;
  helpNav.hidden = compact && !compactChaptersOpen;
  helpChaptersToggle.setAttribute("aria-expanded", String(!helpNav.hidden));
  if (!compact && active === helpChaptersToggle)
    (chapterLinks.get(activeChapter) || links[0]).focus({
      preventScroll: true,
    });
  placeReadingIndicator();
}
helpChaptersToggle.addEventListener("click", () => {
  compactChaptersOpen = !compactChaptersOpen;
  syncChapterDisclosure();
});
compactHelp.addEventListener("change", syncChapterDisclosure);
readingIndicator.className = "wiki-nav-indicator";
readingIndicator.setAttribute("aria-hidden", "true");
helpNav.classList.add("has-reading-indicator");
helpNav.prepend(readingIndicator);
function placeReadingIndicator() {
  const link = chapterLinks.get(activeChapter);
  readingIndicator.hidden = !link || link.hidden || helpNav.hidden;
  if (readingIndicator.hidden) return;
  readingIndicator.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
  readingIndicator.style.width = link.offsetWidth + "px";
  readingIndicator.style.height = link.offsetHeight + "px";
}
function activateChapter(section) {
  const id = section?.id;
  if (!id) return;
  const changed = activeChapter !== id;
  activeChapter = id;
  for (const link of links) {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
  placeReadingIndicator();
  if (
    changed &&
    helpAside.scrollHeight > helpAside.clientHeight &&
    !helpAside.contains(document.activeElement)
  ) {
    const link = chapterLinks.get(id),
      r = link.getBoundingClientRect(),
      a = helpAside.getBoundingClientRect();
    const delta =
      r.top < a.top + 16
        ? r.top - a.top - 16
        : r.bottom > a.bottom - 16
          ? r.bottom - a.bottom + 16
          : 0;
    if (delta)
      helpAside.scrollTo({
        top: helpAside.scrollTop + delta,
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
  }
}
function scheduleReadingChapter() {
  if (readingFrame) return;
  readingFrame = requestAnimationFrame(() => {
    readingFrame = 0;
    const visible = sections.filter((section) => !section.hidden),
      line = Math.min(160, innerHeight * 0.24);
    let current = visible[0];
    for (const section of visible)
      if (section.getBoundingClientRect().top <= line) current = section;
      else break;
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2)
      current = visible.at(-1);
    if (current) activateChapter(current);
  });
}
window.addEventListener("scroll", scheduleReadingChapter, { passive: true });
window.addEventListener("resize", scheduleReadingChapter, { passive: true });
document.addEventListener("toggle", scheduleReadingChapter, true);
const readingResize = new ResizeObserver(() => {
  placeReadingIndicator();
  scheduleReadingChapter();
});
readingResize.observe(helpNav);
readingResize.observe(document.getElementById("helpContent"));
search.addEventListener("input", scheduleReadingChapter);

document.addEventListener("click", (event) => {
  const link = event.target.closest?.('a[href^="#"]');
  if (
    !link ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  if (link.dataset.helpMode) {
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
  }
  if (quick.contains(link)) {
    event.preventDefault();
    openSearchResult(link.hash);
    return;
  }
  markSection(link.hash);
});
window.addEventListener("hashchange", () => markSection());
syncChapterDisclosure();
markSection();

const bezierResources = [
  "../static/path-model.js?v=2df485edb90d",
  "../static/numeric-expression.js?v=2df485edb90d",
  "bezier-corridor.js?v=2df485edb90d",
  "bezier-model.js?v=2df485edb90d",
  "bezier-game.js?v=2df485edb90d",
];
const startBezier = document.getElementById("startBezier"),
  closeBezier = document.getElementById("closeBezier"),
  bezierHost = document.getElementById("bezierHost"),
  bezierStatus = document.getElementById("bezierLoadStatus");
let bezierLoaded = false,
  bezierSession = null;
function loadBezierScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(
        Error(
          "Die Übung konnte nicht geladen werden. Prüfe die Verbindung und versuche es erneut.",
        ),
      );
    };
    document.head.append(script);
  });
}
if (startBezier) {
  startBezier.hidden = false;
  startBezier.addEventListener("click", async () => {
    startBezier.disabled = true;
    document.getElementById("bezierLoadProgress").hidden = false;
    bezierStatus.textContent = "Übung wird geladen …";
    bezierHost.setAttribute("aria-busy", "true");
    try {
      if (!bezierLoaded) {
        for (const resource of bezierResources)
          await loadBezierScript(resource);
        bezierLoaded = true;
      }
      bezierHost.hidden = false;
      bezierSession = MKWBezierLesson.mount(bezierHost);
      closeBezier.hidden = false;
      startBezier.hidden = true;
      bezierStatus.textContent = "";
      bezierHost.querySelector("select").focus({ preventScroll: true });
    } catch (error) {
      bezierStatus.textContent = error.message;
    } finally {
      document.getElementById("bezierLoadProgress").hidden = true;
      startBezier.disabled = false;
      bezierHost.setAttribute("aria-busy", "false");
    }
  });
  closeBezier.addEventListener("click", () => {
    bezierSession?.close();
    bezierSession = null;
    bezierHost.hidden = true;
    closeBezier.hidden = true;
    startBezier.hidden = false;
    bezierStatus.textContent =
      "Übung beendet. Dein Studio-Projekt bleibt unverändert.";
    startBezier.focus({ preventScroll: true });
  });
}

const shortcutGroups = [...document.querySelectorAll("[data-shortcut-group]")],
  shortcutRows = shortcutGroups.flatMap((group) => [
    ...group.querySelectorAll(".shortcut-entry"),
  ]),
  shortcutSearch = document.getElementById("shortcutSearch"),
  shortcutScope = document.getElementById("shortcutScope"),
  shortcutCount = document.getElementById("shortcutCount");
const shortcutNormalize = (value) =>
  normalize(
    value
      .replaceAll("⌘", " cmd ")
      .replaceAll("⌥", " alt ")
      .replaceAll("⇧", " shift "),
  )
    .replace(/\bstrg\b/g, "ctrl")
    .replace(/\bcontrol\b/g, "ctrl")
    .replace(/\bcommand\b/g, "cmd")
    .replace(/\boption\b/g, "alt")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const shortcutIndex = new Map(
  shortcutRows.map((row) => [
    row,
    {
      text: shortcutNormalize(row.textContent),
      keys: new Set(
        shortcutNormalize(
          row.querySelector(".shortcut-keys").textContent,
        ).split(/\s+/),
      ),
    },
  ]),
);
function filterShortcuts() {
  const words = shortcutNormalize(shortcutSearch.value)
      .split(/\s+/)
      .filter(Boolean),
    scope = shortcutScope.value;
  let count = 0;
  for (const group of shortcutGroups) {
    let matches = 0;
    for (const row of group.querySelectorAll(".shortcut-entry")) {
      row.hidden =
        (scope !== "all" && scope !== group.id) ||
        !words.every((word) =>
          word.length === 1
            ? shortcutIndex.get(row).keys.has(word)
            : shortcutIndex.get(row).text.includes(word),
        );
      if (!row.hidden) matches++;
    }
    group.hidden = !matches;
    count += matches;
  }
  shortcutCount.hidden = false;
  shortcutCount.textContent = `${count} von ${shortcutRows.length} Einträgen`;
  document.getElementById("shortcutEmpty").hidden = count !== 0;
  scheduleReadingChapter();
}
if (shortcutSearch) {
  document.getElementById("shortcutFilters").hidden = false;
  shortcutSearch.addEventListener("input", filterShortcuts);
  shortcutScope.addEventListener("change", filterShortcuts);
  document.getElementById("shortcutReset").onclick = () => {
    shortcutSearch.value = "";
    shortcutScope.value = "all";
    filterShortcuts();
    shortcutSearch.focus({ preventScroll: true });
  };
  shortcutSearch.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      (shortcutSearch.value || shortcutScope.value !== "all")
    ) {
      event.preventDefault();
      event.stopPropagation();
      document.getElementById("shortcutReset").click();
    }
  });
  filterShortcuts();
}
search.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && search.value) {
    event.preventDefault();
    event.stopPropagation();
    clear.click();
  }
});
