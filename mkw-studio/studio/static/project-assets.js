/* Pure project-file boundary. Hidden elements remain; deleted/unreferenced assets do not. */
(function (root) {
  "use strict";
  const copy = (value) => JSON.parse(JSON.stringify(value));
  function references(project) {
    const images = new Set(),
      logos = new Set(),
      fonts = new Set();
    for (const logo of project.logos || [])
      if (logo.projectLogo === true && logo.purpose !== "sponsor")
        logos.add(logo.id);
    for (const board of project.boards || []) {
      images.add(board.imageId);
      for (const group of board.sponsors?.groups || [])
        for (const logo of group.logos || []) logos.add(logo.id);
      if (board.sponsors?.groups?.length) fonts.add("Replica LL");
      for (const [key, element] of Object.entries(board.elements || {})) {
        if (key === "logo") {
          if (element.source && !["white", "black"].includes(element.source))
            logos.add(element.source);
        } else {
          if (element.role) fonts.add(element.role);
          for (const s of element.characterStyles || [])
            if (s.font) fonts.add(s.font);
        }
      }
    }
    for (const object of project.carousel?.objects || []) {
      if (
        object.type === "logo" &&
        object.source &&
        !["white", "black"].includes(object.source)
      )
        logos.add(object.source);
      if (
        ["image", "angle"].includes(object.type) ||
        (object.type === "gradient" && object.gradientFillMode === "image") ||
        (["path", "shape"].includes(object.type) && object.fillMode === "image")
      )
        if (object.imageId) images.add(object.imageId);
      if (object.strokeMode === "image" && object.strokeImageId)
        images.add(object.strokeImageId);
      if (object.type === "text") {
        if (object.font) fonts.add(object.font);
        for (const s of object.characterStyles || [])
          if (s.font) fonts.add(s.font);
      }
    }
    return { images, logos, fonts };
  }
  function customLogos(project) {
    return (project.logos || []).filter(
      (logo) =>
        logo.purpose !== "sponsor" && !["black", "white"].includes(logo.id),
    );
  }
  function logoRemoval(project, id, isLocked = (item) => !!item.locked) {
    const asset = customLogos(project).find((logo) => logo.id === id);
    if (!asset) return null;
    const objects = (project.carousel?.objects || []).filter(
      (item) => item.type === "logo" && item.source === id,
    );
    const boards = (project.boards || [])
      .map((board) => board.elements?.logo)
      .filter((item) => item?.source === id);
    const sponsorUse = (project.boards || []).some((board) =>
      board.sponsors?.groups?.some((group) =>
        group.logos?.some((logo) => logo.id === id),
      ),
    );
    return {
      asset,
      objects,
      boards,
      blocked: sponsorUse || objects.some(isLocked) || boards.some(isLocked),
    };
  }
  function removeCustomLogo(project, id, builtinRatio, isLocked) {
    const plan = logoRemoval(project, id, isLocked);
    if (
      !plan ||
      plan.blocked ||
      !Number.isFinite(builtinRatio) ||
      builtinRatio <= 0
    )
      return false;
    for (const item of plan.objects) {
      item.source = "black";
      item.visible = false;
      item.h = item.w * builtinRatio;
    }
    for (const item of plan.boards) {
      item.source = "black";
      item.visible = false;
    }
    project.logos = project.logos.filter((logo) => logo !== plan.asset);
    return true;
  }
  function prune(project) {
    const refs = references(project);
    project.images = (project.images || []).filter((im) =>
      refs.images.has(im.id),
    );
    project.logos = (project.logos || []).filter((logo) =>
      refs.logos.has(logo.id),
    );
    for (const key of [
      "textOverrides",
      "textTypeOverrides",
      "familyOverrides",
      "sponsorOverrides",
      "angleOverrides",
    ])
      if (project[key])
        for (const id of Object.keys(project[key]))
          if (!refs.images.has(id)) delete project[key][id];
    for (const object of project.carousel?.objects || []) {
      if (!refs.images.has(object.imageId)) delete object.imageId;
      if (!refs.images.has(object.strokeImageId)) delete object.strokeImageId;
    }
    return project;
  }
  function capture(project) {
    // Clone mutable layout data while sharing immutable asset records. Keeping
    // asset identity lets the store reuse hashes without retaining deleted data.
    const metadata = { ...project };
    for (const name of ["images", "logos", "fonts"]) metadata[name] = [];
    const result = copy(metadata);
    for (const name of ["images", "logos", "fonts"])
      result[name] = [...(project[name] || [])];
    return result;
  }
  function compact(project) {
    const refs = references(project),
      collections = {
        images: (project.images || []).filter((im) => refs.images.has(im.id)),
        logos: (project.logos || []).filter((logo) => refs.logos.has(logo.id)),
        fonts: (project.fonts || []).filter((font) =>
          refs.fonts.has(font.role),
        ),
      };
    const metadata = { ...project };
    for (const [name, items] of Object.entries(collections))
      metadata[name] = items.map(({ data, original, ...item }) => item);
    const result = copy(metadata);
    for (const [name, items] of Object.entries(collections))
      result[name].forEach((item, index) => (item.data = items[index].data));
    prune(result);
    result.fonts = (result.fonts || []).filter((font) =>
      refs.fonts.has(font.role),
    );
    // The working PNG is lossless and full resolution. Packing the raw input again is redundant.
    for (const im of result.images) delete im.original;
    delete result.exportOptions;
    delete result.toolPreferences;
    result.assetFormat = 2;
    return result;
  }
  function hydrate(project) {
    for (const im of project.images || [])
      if (!im.original) im.original = im.data;
    return project;
  }
  // Portable archives never contain this object in their SQLite JSON.
  // Only the archive reader or IndexedDB supplies a binary-backed image.
  function deferred(source) {
    return (
      typeof Blob !== "undefined" &&
      source?.blob instanceof Blob &&
      source.blob.size === source.length &&
      /^[a-f0-9]{64}$/.test(source.hash) &&
      source.encoding === "base64" &&
      /^data:image\/[a-z0-9.+-]+;base64,$/i.test(source.prefix)
    );
  }
  function sourcePrefix(source) {
    return typeof source === "string"
      ? source
      : deferred(source)
        ? source.prefix
        : "";
  }
  const api = {
    references,
    customLogos,
    logoRemoval,
    removeCustomLogo,
    prune,
    capture,
    compact,
    hydrate,
    deferred,
    sourcePrefix,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWProjectAssets = api;
})(globalThis);
